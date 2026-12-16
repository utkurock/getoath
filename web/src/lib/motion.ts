import { type RefObject, useEffect, useRef, useState } from "react";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True once the element has scrolled into view. */
export function useInView<T extends Element>(threshold = 0.2): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, threshold]);
  return [ref, seen];
}

/** Counts from 0 to `target` once `start` is true. */
export function useCountUp(target: number, start: boolean, ms = 1400, decimals = 0): string {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!start) return;
    if (prefersReducedMotion()) return setValue(target);
    let frame = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min((t - t0) / ms, 1);
      setValue(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, start, ms]);
  return value.toFixed(decimals);
}

/** Adds the `in` class to `.reveal` elements as they scroll into view. */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const els = root.current?.querySelectorAll(".reveal");
    if (!els?.length) return;
    if (prefersReducedMotion()) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [root]);
}

/** Glides to the element with `id`, or jumps there when the reader asked for less motion. */
export function scrollToSection(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

/**
 * Pins `stage` while its `pin` scrolls past and turns that vertical scroll into the horizontal
 * travel of `track`, on screens matching `query`. Sets on the stage --p (0..1, progress) and on
 * each card --f (1 when centred, 0 a card away) and --d (its signed distance from the centre), and
 * adds `pinned` to the pin's parent while active. With reduced motion, or off those screens,
 * nothing is pinned and the track is left as the page styles it.
 */
export function useScrollTrack(
  pin: RefObject<HTMLElement | null>,
  stage: RefObject<HTMLElement | null>,
  track: RefObject<HTMLElement | null>,
  query = "(max-width: 900px)",
) {
  useEffect(() => {
    const p = pin.current;
    const s = stage.current;
    const t = track.current;
    if (!p || !s || !t) return;
    const mq = window.matchMedia(query);
    let frame = 0;

    const reset = () => {
      p.parentElement?.classList.remove("pinned");
      p.style.height = "";
      t.style.transform = "";
    };

    const update = () => {
      frame = 0;
      if (!mq.matches || prefersReducedMotion()) return reset();
      p.parentElement?.classList.add("pinned");
      // From the first card centred to the last. Measured on the cards, not t.scrollWidth: Safari
      // reports that too wide here, and the last card slid away with the others.
      const cards = t.children;
      const first = cards[0] as HTMLElement | undefined;
      const last = cards[cards.length - 1] as HTMLElement | undefined;
      const travel = first && last ? Math.max(last.offsetLeft - first.offsetLeft, 0) : 0;
      // Each px of sideways travel takes about two of scrolling, so the cards drift rather than dart.
      p.style.height = `${s.offsetHeight + travel * 2.2}px`;
      const box = p.getBoundingClientRect();
      const progress = Math.min(Math.max(-box.top / Math.max(box.height - s.offsetHeight, 1), 0), 1);
      t.style.transform = `translate3d(${(-progress * travel).toFixed(1)}px, 0, 0)`;
      s.style.setProperty("--p", progress.toFixed(4));
      const mid = s.clientWidth / 2;
      for (const card of Array.from(t.children) as HTMLElement[]) {
        const r = card.getBoundingClientRect();
        const d = Math.min(Math.max((r.left + r.width / 2 - mid) / r.width, -1), 1);
        card.style.setProperty("--d", d.toFixed(3));
        card.style.setProperty("--f", (1 - Math.abs(d)).toFixed(3));
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    mq.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mq.removeEventListener("change", schedule);
      reset();
    };
  }, [pin, stage, track, query]);
}
