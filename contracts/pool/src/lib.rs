//! OATH commitment pools.
//!
//! A pool has a goal, a fixed stake and a deadline. Linked accounts commit by
//! locking the stake. The verifier attests finishers until the proof window
//! closes. After that every finisher can be paid their stake plus an even
//! share of the missed stakes (minus the protocol fee). Rounding dust, the fee,
//! and every stake of a pool nobody finished go to the treasury.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, BytesN, ContractExecutable, Env, String,
};

const DAY_LEDGERS: u32 = 17_280;
const DAY_SECONDS: u64 = 86_400;
const TTL_THRESHOLD: u32 = DAY_LEDGERS * 30;
const TTL_EXTEND_TO: u32 = DAY_LEDGERS * 60;
const BPS: i128 = 10_000;
const MAX_FEE_BPS: u32 = 2_500;
const MAX_PROOF_WINDOW: u64 = 6 * 60 * 60;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    PoolNotFound = 1,
    InvalidPool = 2,
    InvalidConfig = 3,
    NotLinked = 4,
    NotOpen = 5,
    AlreadyCommitted = 6,
    NotCommitted = 7,
    ProofWindowClosed = 8,
    NotSettled = 9,
    NothingToClaim = 10,
    AlreadySwept = 11,
    /// The account is already in another pool that closes the same UTC day.
    OnePoolADay = 12,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Kind {
    Run = 0,
    Walk = 1,
    RunWalk = 2,
    Steps = 3,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum EntryState {
    Committed = 0,
    Finished = 1,
    Paid = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub verifier: Address,
    pub treasury: Address,
    pub token: Address,
    pub fee_bps: u32,
    pub proof_window: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pool {
    pub name: String,
    pub kind: Kind,
    /// Meters, or steps for `Kind::Steps`.
    pub goal: u32,
    pub stake: i128,
    pub opens_at: u64,
    pub closes_at: u64,
    pub settles_at: u64,
    pub fee_bps: u32,
    pub committed: u32,
    pub finished: u32,
    pub swept: bool,
}

/// Outcome of a settled pool.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Split {
    /// Paid to each finisher on top of their own stake.
    pub share: i128,
    /// Fee, rounding dust, or every stake when nobody finished.
    pub treasury: i128,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
    NextId,
    Pool(u32),
    Entry(u32, Address),
    Linked(Address),
    /// The pool an account joined on a UTC day (days since 1970), kept until that day is over.
    Day(Address, u64),
}

#[contractevent]
pub struct PoolCreated {
    #[topic]
    pub pool_id: u32,
    pub closes_at: u64,
}

#[contractevent]
pub struct Linked {
    #[topic]
    pub user: Address,
    pub linked: bool,
}

#[contractevent]
pub struct Committed {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub user: Address,
    pub stake: i128,
}

#[contractevent]
pub struct Finished {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub user: Address,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub user: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Swept {
    #[topic]
    pub pool_id: u32,
    pub amount: i128,
}

#[contract]
pub struct OathPool;

#[contractimpl]
impl OathPool {
    pub fn __constructor(
        env: Env,
        admin: Address,
        verifier: Address,
        treasury: Address,
        token: Address,
        fee_bps: u32,
        proof_window: u64,
    ) {
        let config = Config { admin, verifier, treasury, token, fee_bps, proof_window };
        validate_config(&env, &config);
        env.storage().instance().set(&DataKey::Config, &config);
        env.storage().instance().set(&DataKey::NextId, &0u32);
    }

    // ---- admin -----------------------------------------------------------

    pub fn update_config(
        env: Env,
        admin: Address,
        verifier: Address,
        treasury: Address,
        fee_bps: u32,
        proof_window: u64,
    ) {
        let current = config(&env);
        current.admin.require_auth();
        let next = Config { admin, verifier, treasury, token: current.token, fee_bps, proof_window };
        validate_config(&env, &next);
        env.storage().instance().set(&DataKey::Config, &next);
        bump_instance(&env);
    }

    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        config(&env).admin.require_auth();
        env.deployer().update_current_contract(ContractExecutable::Wasm(wasm_hash));
    }

    pub fn create_pool(
        env: Env,
        name: String,
        kind: Kind,
        goal: u32,
        stake: i128,
        opens_at: u64,
        closes_at: u64,
    ) -> u32 {
        let cfg = config(&env);
        cfg.admin.require_auth();
        if goal == 0 || stake <= 0 || opens_at >= closes_at || closes_at <= now(&env) {
            panic_with_error!(&env, Error::InvalidPool);
        }

        let id: u32 = env.storage().instance().get(&DataKey::NextId).unwrap_or(0);
        let pool = Pool {
            name,
            kind,
            goal,
            stake,
            opens_at,
            closes_at,
            settles_at: closes_at + cfg.proof_window,
            fee_bps: cfg.fee_bps,
            committed: 0,
            finished: 0,
            swept: false,
        };
        save_pool(&env, id, &pool);
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        bump_instance(&env);

        PoolCreated { pool_id: id, closes_at }.publish(&env);
        id
    }

    // ---- verifier --------------------------------------------------------

    /// Marks an account as having a phone linked. Only linked accounts can commit.
    pub fn set_linked(env: Env, user: Address, linked: bool) {
        config(&env).verifier.require_auth();
        let key = DataKey::Linked(user.clone());
        if linked {
            env.storage().persistent().set(&key, &true);
            bump(&env, &key);
        } else {
            env.storage().persistent().remove(&key);
        }
        bump_instance(&env);
        Linked { user, linked }.publish(&env);
    }

    /// Records that `user` met the goal of `pool_id`.
    pub fn attest(env: Env, pool_id: u32, user: Address) {
        config(&env).verifier.require_auth();
        let mut pool = load_pool(&env, pool_id);
        if now(&env) >= pool.settles_at {
            panic_with_error!(&env, Error::ProofWindowClosed);
        }
        let key = DataKey::Entry(pool_id, user.clone());
        match env.storage().persistent().get::<_, EntryState>(&key) {
            Some(EntryState::Committed) => {}
            _ => panic_with_error!(&env, Error::NotCommitted),
        }
        env.storage().persistent().set(&key, &EntryState::Finished);
        bump(&env, &key);
        pool.finished += 1;
        save_pool(&env, pool_id, &pool);
        bump_instance(&env);

        Finished { pool_id, user }.publish(&env);
    }

    // ---- users -----------------------------------------------------------

    pub fn commit(env: Env, user: Address, pool_id: u32) {
        user.require_auth();
        let cfg = config(&env);
        if !is_linked(&env, &user) {
            panic_with_error!(&env, Error::NotLinked);
        }
        let mut pool = load_pool(&env, pool_id);
        let t = now(&env);
        if t < pool.opens_at || t >= pool.closes_at {
            panic_with_error!(&env, Error::NotOpen);
        }
        let key = DataKey::Entry(pool_id, user.clone());
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::AlreadyCommitted);
        }
        // One pool a day: the day is the UTC day the pool closes on.
        let day = DataKey::Day(user.clone(), pool.closes_at / DAY_SECONDS);
        if env.storage().temporary().has(&day) {
            panic_with_error!(&env, Error::OnePoolADay);
        }
        env.storage().temporary().set(&day, &pool_id);
        env.storage().temporary().extend_ttl(&day, DAY_LEDGERS * 2, DAY_LEDGERS * 2);

        token::Client::new(&env, &cfg.token).transfer(&user, &env.current_contract_address(), &pool.stake);

        env.storage().persistent().set(&key, &EntryState::Committed);
        bump(&env, &key);
        pool.committed += 1;
        save_pool(&env, pool_id, &pool);
        bump_instance(&env);

        Committed { pool_id, user, stake: pool.stake }.publish(&env);
    }

    /// Pays a finisher of a settled pool. Anyone may call it; funds only go to `user`.
    pub fn claim(env: Env, pool_id: u32, user: Address) -> i128 {
        let cfg = config(&env);
        let pool = load_pool(&env, pool_id);
        let split = settled_split(&env, &pool);
        let key = DataKey::Entry(pool_id, user.clone());
        match env.storage().persistent().get::<_, EntryState>(&key) {
            Some(EntryState::Finished) => {}
            _ => panic_with_error!(&env, Error::NothingToClaim),
        }
        env.storage().persistent().set(&key, &EntryState::Paid);
        bump(&env, &key);

        let amount = pool.stake + split.share;
        token::Client::new(&env, &cfg.token).transfer(&env.current_contract_address(), &user, &amount);
        bump_instance(&env);

        Paid { pool_id, user, amount }.publish(&env);
        amount
    }

    /// Sends the treasury's part of a settled pool. Anyone may call it once.
    pub fn sweep(env: Env, pool_id: u32) -> i128 {
        let cfg = config(&env);
        let mut pool = load_pool(&env, pool_id);
        let split = settled_split(&env, &pool);
        if pool.swept {
            panic_with_error!(&env, Error::AlreadySwept);
        }
        pool.swept = true;
        save_pool(&env, pool_id, &pool);

        if split.treasury > 0 {
            token::Client::new(&env, &cfg.token).transfer(
                &env.current_contract_address(),
                &cfg.treasury,
                &split.treasury,
            );
        }
        bump_instance(&env);

        Swept { pool_id, amount: split.treasury }.publish(&env);
        split.treasury
    }

    // ---- views -----------------------------------------------------------

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn pool_count(env: Env) -> u32 {
        env.storage().instance().get(&DataKey::NextId).unwrap_or(0)
    }

    pub fn pool(env: Env, pool_id: u32) -> Pool {
        load_pool(&env, pool_id)
    }

    pub fn entry(env: Env, pool_id: u32, user: Address) -> Option<EntryState> {
        env.storage().persistent().get(&DataKey::Entry(pool_id, user))
    }

    pub fn is_linked(env: Env, user: Address) -> bool {
        is_linked(&env, &user)
    }

    /// The split as it stands now; final once `settles_at` has passed.
    pub fn split(env: Env, pool_id: u32) -> Split {
        split_of(&load_pool(&env, pool_id))
    }
}

fn now(env: &Env) -> u64 {
    env.ledger().timestamp()
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

fn validate_config(env: &Env, cfg: &Config) {
    if cfg.fee_bps > MAX_FEE_BPS || cfg.proof_window > MAX_PROOF_WINDOW {
        panic_with_error!(env, Error::InvalidConfig);
    }
}

fn is_linked(env: &Env, user: &Address) -> bool {
    let key = DataKey::Linked(user.clone());
    let linked = env.storage().persistent().has(&key);
    if linked {
        bump(env, &key);
    }
    linked
}

fn load_pool(env: &Env, id: u32) -> Pool {
    let key = DataKey::Pool(id);
    match env.storage().persistent().get(&key) {
        Some(pool) => {
            bump(env, &key);
            pool
        }
        None => panic_with_error!(env, Error::PoolNotFound),
    }
}

fn save_pool(env: &Env, id: u32, pool: &Pool) {
    let key = DataKey::Pool(id);
    env.storage().persistent().set(&key, pool);
    bump(env, &key);
}

fn settled_split(env: &Env, pool: &Pool) -> Split {
    if now(env) < pool.settles_at {
        panic_with_error!(env, Error::NotSettled);
    }
    split_of(pool)
}

fn split_of(pool: &Pool) -> Split {
    let missed = i128::from(pool.committed - pool.finished);
    let burned = pool.stake * missed;
    if pool.finished == 0 {
        return Split { share: 0, treasury: burned };
    }
    let fee = burned * i128::from(pool.fee_bps) / BPS;
    let share = (burned - fee) / i128::from(pool.finished);
    Split { share, treasury: burned - share * i128::from(pool.finished) }
}

fn bump(env: &Env, key: &DataKey) {
    env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
