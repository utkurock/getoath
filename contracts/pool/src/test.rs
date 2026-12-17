extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{vec, Vec};

fn code(e: Error) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(e as u32)
}

const XLM: i128 = 10_000_000;
const OPENS: u64 = 1_000_000;
const CLOSES: u64 = OPENS + 86_400;
const WINDOW: u64 = 3_600;

struct Setup<'a> {
    env: Env,
    pool: OathPoolClient<'a>,
    token: TokenClient<'a>,
    treasury: Address,
    users: Vec<Address>,
}

fn setup(users: u32, fee_bps: u32) -> Setup<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(OPENS);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let admin = Address::generate(&env);
    let verifier = Address::generate(&env);
    let treasury = Address::generate(&env);
    let id = env.register(
        OathPool,
        (&admin, &verifier, &treasury, &sac.address(), fee_bps, WINDOW),
    );
    let pool = OathPoolClient::new(&env, &id);
    let token = TokenClient::new(&env, &sac.address());

    let mut list = vec![&env];
    for _ in 0..users {
        let user = Address::generate(&env);
        StellarAssetClient::new(&env, &sac.address()).mint(&user, &(1_000 * XLM));
        pool.set_linked(&user, &true);
        list.push_back(user);
    }
    Setup { env, pool, token, treasury, users: list }
}

impl Setup<'_> {
    fn create(&self, stake: i128) -> u32 {
        self.pool.create_pool(
            &String::from_str(&self.env, "10K Daily"),
            &Kind::RunWalk,
            &10_000,
            &stake,
            &OPENS,
            &CLOSES,
        )
    }

    fn user(&self, i: u32) -> Address {
        self.users.get(i).unwrap()
    }

    fn at(&self, t: u64) {
        self.env.ledger().set_timestamp(t);
    }
}

#[test]
fn finishers_split_missed_stakes_minus_fee() {
    let s = setup(4, 1_000);
    let id = s.create(50 * XLM);
    for i in 0..4 {
        s.pool.commit(&s.user(i), &id);
    }
    assert_eq!(s.token.balance(&s.pool.address), 200 * XLM);

    s.at(CLOSES - 60);
    for i in 0..3 {
        s.pool.attest(&id, &s.user(i));
    }

    s.at(CLOSES + WINDOW);
    // 50 missed, 5 fee, 45 / 3 finishers.
    assert_eq!(s.pool.split(&id), Split { share: 15 * XLM, treasury: 5 * XLM });
    for i in 0..3 {
        assert_eq!(s.pool.claim(&id, &s.user(i)), 65 * XLM);
        assert_eq!(s.token.balance(&s.user(i)), 1_015 * XLM);
    }
    assert_eq!(s.pool.sweep(&id), 5 * XLM);
    assert_eq!(s.token.balance(&s.treasury), 5 * XLM);
    assert_eq!(s.token.balance(&s.user(3)), 950 * XLM);
    assert_eq!(s.token.balance(&s.pool.address), 0);
}

#[test]
fn nobody_finished_sends_everything_to_treasury() {
    let s = setup(3, 1_000);
    let id = s.create(20 * XLM);
    for i in 0..3 {
        s.pool.commit(&s.user(i), &id);
    }
    s.at(CLOSES + WINDOW);
    assert_eq!(s.pool.split(&id), Split { share: 0, treasury: 60 * XLM });
    assert_eq!(s.pool.sweep(&id), 60 * XLM);
    assert_eq!(s.token.balance(&s.pool.address), 0);
}

#[test]
fn everyone_finished_returns_stakes_exactly() {
    let s = setup(2, 1_000);
    let id = s.create(10 * XLM);
    for i in 0..2 {
        s.pool.commit(&s.user(i), &id);
        s.pool.attest(&id, &s.user(i));
    }
    s.at(CLOSES + WINDOW);
    assert_eq!(s.pool.claim(&id, &s.user(0)), 10 * XLM);
    assert_eq!(s.pool.claim(&id, &s.user(1)), 10 * XLM);
    assert_eq!(s.pool.sweep(&id), 0);
}

#[test]
fn rounding_dust_goes_to_treasury_and_pool_drains() {
    let s = setup(5, 1_000);
    let stake = 7;
    let id = s.create(stake);
    for i in 0..5 {
        s.pool.commit(&s.user(i), &id);
    }
    for i in 0..3 {
        s.pool.attest(&id, &s.user(i));
    }
    s.at(CLOSES + WINDOW);
    // burned 14, fee 1, 13 / 3 = 4 each, treasury 1 + 1 dust.
    assert_eq!(s.pool.split(&id), Split { share: 4, treasury: 2 });
    for i in 0..3 {
        s.pool.claim(&id, &s.user(i));
    }
    s.pool.sweep(&id);
    assert_eq!(s.token.balance(&s.pool.address), 0);
}

#[test]
fn commit_requires_user_auth_and_link() {
    let s = setup(1, 0);
    let id = s.create(XLM);
    let stranger = Address::generate(&s.env);
    assert_eq!(s.pool.try_commit(&stranger, &id), Err(Ok(code(Error::NotLinked))));

    s.pool.commit(&s.user(0), &id);
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.user(0));
    assert_eq!(s.pool.try_commit(&s.user(0), &id), Err(Ok(code(Error::AlreadyCommitted))));
}

#[test]
fn one_pool_a_day() {
    let s = setup(2, 0);
    let first = s.create(XLM);
    let second = s.create(2 * XLM);
    s.pool.commit(&s.user(0), &first);
    assert_eq!(s.pool.try_commit(&s.user(0), &second), Err(Ok(code(Error::OnePoolADay))));
    // Others are not held back, and the next day is a new day.
    s.pool.commit(&s.user(1), &second);
    let tomorrow = s.pool.create_pool(
        &String::from_str(&s.env, "10K Daily"),
        &Kind::Steps,
        &10_000,
        &XLM,
        &OPENS,
        &(CLOSES + 86_400),
    );
    s.pool.commit(&s.user(0), &tomorrow);
}

#[test]
fn unlinking_blocks_new_commits() {
    let s = setup(1, 0);
    let id = s.create(XLM);
    s.pool.set_linked(&s.user(0), &false);
    assert!(!s.pool.is_linked(&s.user(0)));
    assert_eq!(s.pool.try_commit(&s.user(0), &id), Err(Ok(code(Error::NotLinked))));
}

#[test]
fn commit_only_while_open() {
    let s = setup(2, 0);
    s.at(OPENS - 10);
    let id = s.create(XLM);
    assert_eq!(s.pool.try_commit(&s.user(0), &id), Err(Ok(code(Error::NotOpen))));
    s.at(CLOSES);
    assert_eq!(s.pool.try_commit(&s.user(1), &id), Err(Ok(code(Error::NotOpen))));
    assert_eq!(s.pool.try_commit(&s.user(1), &99), Err(Ok(code(Error::PoolNotFound))));
}

#[test]
fn attest_rules() {
    let s = setup(2, 0);
    let id = s.create(XLM);
    s.pool.commit(&s.user(0), &id);
    assert_eq!(s.pool.try_attest(&id, &s.user(1)), Err(Ok(code(Error::NotCommitted))));

    s.pool.attest(&id, &s.user(0));
    assert_eq!(s.pool.try_attest(&id, &s.user(0)), Err(Ok(code(Error::NotCommitted))));
    assert_eq!(s.pool.entry(&id, &s.user(0)), Some(EntryState::Finished));

    s.pool.commit(&s.user(1), &id);
    s.at(CLOSES + WINDOW);
    assert_eq!(s.pool.try_attest(&id, &s.user(1)), Err(Ok(code(Error::ProofWindowClosed))));
}

#[test]
fn claim_and_sweep_only_once_after_settlement() {
    let s = setup(2, 0);
    let id = s.create(XLM);
    s.pool.commit(&s.user(0), &id);
    s.pool.commit(&s.user(1), &id);
    s.pool.attest(&id, &s.user(0));

    s.at(CLOSES + WINDOW - 1);
    assert_eq!(s.pool.try_claim(&id, &s.user(0)), Err(Ok(code(Error::NotSettled))));
    assert_eq!(s.pool.try_sweep(&id), Err(Ok(code(Error::NotSettled))));

    s.at(CLOSES + WINDOW);
    assert_eq!(s.pool.try_claim(&id, &s.user(1)), Err(Ok(code(Error::NothingToClaim))));
    assert_eq!(s.pool.claim(&id, &s.user(0)), 2 * XLM);
    assert_eq!(s.pool.try_claim(&id, &s.user(0)), Err(Ok(code(Error::NothingToClaim))));
    s.pool.sweep(&id);
    assert_eq!(s.pool.try_sweep(&id), Err(Ok(code(Error::AlreadySwept))));
}

#[test]
fn fee_is_snapshotted_per_pool_and_capped() {
    let s = setup(2, 1_000);
    let id = s.create(10 * XLM);
    let cfg = s.pool.config();
    s.pool.update_config(&cfg.admin, &cfg.verifier, &cfg.treasury, &0, &WINDOW);
    assert_eq!(s.pool.pool(&id).fee_bps, 1_000);
    assert_eq!(
        s.pool.try_update_config(&cfg.admin, &cfg.verifier, &cfg.treasury, &2_501, &WINDOW),
        Err(Ok(code(Error::InvalidConfig)))
    );
}

#[test]
fn create_pool_validates_input() {
    let s = setup(0, 0);
    let name = String::from_str(&s.env, "x");
    let bad = [
        (0u32, XLM, OPENS, CLOSES),
        (1, 0, OPENS, CLOSES),
        (1, XLM, CLOSES, OPENS),
        (1, XLM, OPENS - 10, OPENS),
    ];
    for (goal, stake, open, close) in bad {
        assert_eq!(
            s.pool.try_create_pool(&name, &Kind::Run, &goal, &stake, &open, &close),
            Err(Ok(code(Error::InvalidPool)))
        );
    }
    assert_eq!(s.pool.pool_count(), 0);
}
