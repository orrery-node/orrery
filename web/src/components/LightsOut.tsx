'use client';

// The planet machine on the first page: it comes into view in daylight, and when it stands in the middle of the screen the
// light goes out. Two photographs, fetched when the reader gets near; the machine that moves is on /dark.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

const Photo = ({ of }: { of: 'day' | 'night' }) => (
  <picture className={`lights__photo lights__photo--${of}`} aria-hidden="true">
    <source media="(max-aspect-ratio: 21/20)" srcSet={`/machine/${of}-tall.webp`} />
    <img src={`/machine/${of}.webp`} alt="" loading="lazy" decoding="async" />
  </picture>
);

export default function LightsOut() {
  const box = useRef<HTMLElement>(null);
  const [dark, setDark] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    if (!box.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        clearTimeout(timer);
        if (touched.current || !e.isIntersecting) return;
        timer = setTimeout(() => {
          setDark(true);
          io.disconnect();
        }, 650);
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    io.observe(box.current);
    return () => {
      clearTimeout(timer);
      io.disconnect();
    };
  }, []);

  return (
    <section ref={box} className={`lights${dark ? ' is-dark' : ''}`} id="dark">
      <Photo of="day" />
      <Photo of="night" />
      <div className="lights__text">
        <h2>
          Turn off the light. <span className="lead">Ask what you wouldn&apos;t say out loud.</span>
        </h2>
        <p>
          Your question is locked in your browser and becomes a green bead. Watch it roll to a computer that can read it and can&apos;t
          see who asked.
        </p>
        <div className="cta">
          <Link href="/dark" className="pill">
            Ask in the dark
          </Link>
          <button
            type="button"
            className="lights__switch"
            aria-pressed={!dark}
            onClick={() => {
              touched.current = true;
              setDark(!dark);
            }}
          >
            <i aria-hidden="true" />
            Light
          </button>
        </div>
      </div>
    </section>
  );
}
