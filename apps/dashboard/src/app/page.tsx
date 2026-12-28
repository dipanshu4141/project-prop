'use client';

import Link from 'next/link';
import { useEffect } from 'react';

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600;9..40,700&display=swap');

  .gc {
    --ink:    #0B1F14;
    --ink2:   #1A3525;
    --em:     #10b981;
    --em-dk:  #059669;
    --em-lt:  #34d399;
    --sand:   #F7F5F0;
    --sand2:  #EDE9E1;
    --muted:  #6B7E6E;
    --border: rgba(11,31,20,0.10);
    --serif:  'Instrument Serif', Georgia, serif;
    --sans:   'DM Sans', system-ui, sans-serif;
    font-family: var(--sans);
    background: var(--sand);
    color: var(--ink);
    -webkit-font-smoothing: antialiased;
    overflow-x: hidden;
    line-height: 1.5;
    min-height: 100vh;
  }
  .gc *, .gc *::before, .gc *::after { margin: 0; padding: 0; box-sizing: border-box; }
  .gc a { color: inherit; }

  /* ── NAV ── */
  .gc .nav {
    position: fixed; top: 0; left: 0; right: 0; z-index: 100;
    height: 68px; padding: 0 clamp(20px, 4vw, 48px);
    display: flex; align-items: center; justify-content: space-between;
    background: rgba(247,245,240,0.78);
    backdrop-filter: blur(18px) saturate(1.4);
    border-bottom: 1px solid var(--border);
  }
  .gc .logo { display: flex; align-items: center; gap: 10px; text-decoration: none; }
  .gc .logo-mark {
    width: 32px; height: 32px; border-radius: 9px; overflow: hidden;
    box-shadow: 0 2px 8px rgba(11,31,20,0.15);
  }
  .gc .logo-mark img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .gc .logo-text { font-family: var(--serif); font-size: 21px; letter-spacing: -0.3px; }
  .gc .nav-links { display: flex; align-items: center; gap: 28px; }
  .gc .nav-links a { font-size: 14px; color: var(--muted); text-decoration: none; transition: color .2s; }
  .gc .nav-links a:hover { color: var(--ink); }
  .gc .nav-actions { display: flex; align-items: center; gap: 10px; }

  .gc .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    font-family: var(--sans); font-weight: 600; text-decoration: none; cursor: pointer;
    border-radius: 12px; transition: all .2s ease; white-space: nowrap;
  }
  .gc .btn-ghost {
    padding: 9px 18px; font-size: 14px; font-weight: 500;
    color: var(--ink); background: transparent; border: 1.5px solid var(--border);
  }
  .gc .btn-ghost:hover { border-color: var(--ink); background: rgba(11,31,20,0.04); }
  .gc .btn-dark {
    padding: 10px 20px; font-size: 14px; color: #fff; background: var(--ink);
    box-shadow: 0 6px 18px rgba(11,31,20,0.18);
  }
  .gc .btn-dark:hover { background: var(--ink2); transform: translateY(-1px); }
  .gc .btn-dark svg, .gc .btn-lg svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

  /* ── HERO ── */
  .gc .hero {
    position: relative; overflow: hidden;
    min-height: 100vh; display: flex; align-items: center;
    padding: 130px clamp(20px, 5vw, 64px) 90px;
  }
  .gc .hero-grid {
    position: absolute; inset: 0; z-index: 0; pointer-events: none;
    background-image:
      linear-gradient(rgba(11,31,20,0.05) 1px, transparent 1px),
      linear-gradient(90deg, rgba(11,31,20,0.05) 1px, transparent 1px);
    background-size: 56px 56px;
    -webkit-mask-image: radial-gradient(ellipse 75% 65% at 30% 40%, #000 20%, transparent 100%);
    mask-image: radial-gradient(ellipse 75% 65% at 30% 40%, #000 20%, transparent 100%);
  }
  .gc .hero-glow {
    position: absolute; width: 720px; height: 720px; top: -200px; right: -200px;
    border-radius: 50%; pointer-events: none; z-index: 0;
    background: radial-gradient(circle, rgba(16,185,129,0.16) 0%, transparent 65%);
  }
  .gc .hero-inner {
    position: relative; z-index: 1; max-width: 1180px; margin: 0 auto; width: 100%;
    display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 64px; align-items: center;
  }

  .gc .eyebrow {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 6px 14px; border-radius: 999px;
    background: #fff; border: 1px solid var(--border);
    font-size: 12px; font-weight: 600; letter-spacing: .3px; color: var(--em-dk);
    box-shadow: 0 1px 2px rgba(11,31,20,0.04);
  }
  .gc .eyebrow-dot {
    width: 7px; height: 7px; border-radius: 50%; background: var(--em);
    box-shadow: 0 0 0 0 rgba(16,185,129,.5); animation: ping 2.2s ease-out infinite;
  }
  @keyframes ping {
    0% { box-shadow: 0 0 0 0 rgba(16,185,129,.5); }
    70%,100% { box-shadow: 0 0 0 8px rgba(16,185,129,0); }
  }

  .gc .hero h1 {
    font-family: var(--serif); font-weight: 400;
    font-size: clamp(3.1rem, 6.6vw, 5.6rem);
    line-height: 1.0; letter-spacing: -2.4px;
    margin: 26px 0 24px;
  }
  .gc .hero h1 em { font-style: italic; position: relative; white-space: nowrap; }
  .gc .hero h1 em::after {
    content: ''; position: absolute; left: 2%; right: 2%; bottom: .08em; height: .14em;
    background: var(--em); opacity: .35; border-radius: 4px; z-index: -1;
  }

  .gc .hero-sub {
    font-size: 18px; line-height: 1.7; color: var(--muted); max-width: 520px; margin-bottom: 36px;
  }
  .gc .hero-actions { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 40px; }
  .gc .btn-lg { padding: 15px 28px; font-size: 15px; border-radius: 14px; }
  .gc .btn-lg.btn-dark { box-shadow: 0 10px 28px rgba(11,31,20,0.22); }
  .gc .btn-lg.btn-dark:hover { box-shadow: 0 14px 34px rgba(11,31,20,0.28); transform: translateY(-2px); }
  .gc .btn-soft {
    padding: 15px 26px; font-size: 15px; font-weight: 500; color: var(--ink);
    background: transparent; border: 1.5px solid var(--border); border-radius: 14px;
    display: inline-flex; align-items: center; justify-content: center; text-decoration: none;
  }
  .gc .btn-soft:hover { border-color: var(--ink); background: rgba(11,31,20,0.04); }

  .gc .trust { display: flex; flex-wrap: wrap; gap: 18px 24px; }
  .gc .trust span {
    display: inline-flex; align-items: center; gap: 8px;
    font-size: 13.5px; color: var(--muted);
  }
  .gc .trust svg { width: 16px; height: 16px; stroke: var(--em); fill: none; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }

  .gc .hero-visual { position: relative; height: 520px; }
  .gc .float-card {
    position: absolute; background: #fff; border: 1px solid var(--border);
    border-radius: 18px; padding: 16px 18px;
    box-shadow: 0 24px 60px rgba(11,31,20,0.10), 0 2px 6px rgba(11,31,20,0.05);
  }
  .gc .fc-1 { top: 20px; left: 0; width: 300px; animation: bob 7s ease-in-out infinite; }
  .gc .fc-2 { top: 190px; right: 0; width: 290px; animation: bob 8s ease-in-out infinite reverse; }
  .gc .fc-3 { bottom: 10px; left: 40px; width: 270px; animation: bob 9s ease-in-out infinite; }
  @keyframes bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }

  .gc .fc-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
  .gc .fc-ico {
    width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; background: var(--sand2);
  }
  .gc .fc-ico svg { width: 17px; height: 17px; stroke: var(--ink); fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .gc .fc-title { font-size: 13.5px; font-weight: 700; }
  .gc .fc-sub { font-size: 11.5px; color: var(--muted); }
  .gc .fc-body { font-size: 13px; color: var(--muted); line-height: 1.6; }
  .gc .tag {
    display: inline-block; margin-top: 12px; padding: 4px 10px; border-radius: 999px;
    font-size: 11px; font-weight: 600; background: rgba(16,185,129,.12); color: var(--em-dk);
  }
  .gc .tag.warn { background: rgba(245,158,11,.14); color: #b45309; }
  .gc .match-bar { height: 6px; border-radius: 6px; background: var(--sand2); margin-top: 12px; overflow: hidden; }
  .gc .match-bar i { display: block; height: 100%; width: 92%; background: linear-gradient(90deg, var(--em), var(--em-lt)); border-radius: 6px; }

  /* ── SECTIONS ── */
  .gc section { position: relative; }
  .gc .wrap { max-width: 1180px; margin: 0 auto; padding: 0 clamp(20px, 5vw, 64px); }

  .gc .kicker {
    font-size: 12px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase;
    color: var(--em-dk); display: inline-flex; align-items: center; gap: 10px; margin-bottom: 16px;
  }
  .gc .kicker::before { content: ''; width: 22px; height: 2px; background: var(--em); border-radius: 2px; }
  .gc .h2 {
    font-family: var(--serif); font-weight: 400;
    font-size: clamp(2.2rem, 4.2vw, 3.3rem); line-height: 1.08; letter-spacing: -1.2px;
    margin-bottom: 16px;
  }
  .gc .h2 em { font-style: italic; }
  .gc .lead { font-size: 16.5px; color: var(--muted); line-height: 1.75; max-width: 560px; }

  /* ── FEATURES (bento) ── */
  .gc .features { padding: 120px 0 80px; }
  .gc .features-head { display: flex; justify-content: space-between; align-items: end; gap: 40px; flex-wrap: wrap; margin-bottom: 56px; }
  .gc .bento { display: grid; grid-template-columns: repeat(6, 1fr); gap: 16px; }
  .gc .card {
    background: #fff; border: 1px solid var(--border); border-radius: 22px; padding: 30px;
    transition: transform .25s ease, box-shadow .25s ease, border-color .25s ease;
    position: relative; overflow: hidden;
  }
  .gc .card:hover { transform: translateY(-3px); box-shadow: 0 18px 44px rgba(11,31,20,0.08); border-color: rgba(11,31,20,0.2); }
  .gc .span-4 { grid-column: span 4; }
  .gc .span-2 { grid-column: span 2; }
  .gc .span-3 { grid-column: span 3; }
  .gc .card.dark { background: var(--ink); border-color: transparent; color: #fff; }
  .gc .card.dark .c-desc { color: rgba(255,255,255,.6); }
  .gc .card.dark .ico { background: rgba(255,255,255,.08); }
  .gc .card.dark .ico svg { stroke: var(--em-lt); }

  .gc .ico {
    width: 46px; height: 46px; border-radius: 14px; background: var(--sand2);
    display: flex; align-items: center; justify-content: center; margin-bottom: 22px;
  }
  .gc .ico svg { width: 21px; height: 21px; stroke: var(--ink); fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .gc .c-title { font-size: 17px; font-weight: 700; margin-bottom: 8px; letter-spacing: -.2px; }
  .gc .c-desc { font-size: 14px; color: var(--muted); line-height: 1.7; }
  .gc .c-num {
    position: absolute; right: 26px; top: 22px; font-family: var(--serif); font-size: 44px;
    color: rgba(11,31,20,0.06); line-height: 1;
  }

  /* ── HOW IT WORKS ── */
  .gc .how { padding: 40px 0 110px; }
  .gc .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 56px; position: relative; }
  .gc .step {
    padding: 32px 28px; border-radius: 22px; background: transparent;
    border: 1px dashed rgba(11,31,20,0.18);
  }
  .gc .step-no {
    width: 44px; height: 44px; border-radius: 50%; background: var(--ink); color: #fff;
    display: flex; align-items: center; justify-content: center;
    font-family: var(--serif); font-size: 20px; margin-bottom: 22px;
    box-shadow: 0 0 0 6px var(--sand);
  }
  .gc .step h3 { font-size: 18px; font-weight: 700; margin-bottom: 10px; letter-spacing: -.2px; }
  .gc .step p { font-size: 14px; color: var(--muted); line-height: 1.7; }

  /* ── CTA ── */
  .gc .cta { padding: 0 0 110px; }
  .gc .cta-strip {
    position: relative; overflow: hidden; border-radius: 30px;
    background: var(--ink); color: #fff; padding: 88px clamp(28px, 6vw, 80px);
    text-align: center;
  }
  .gc .cta-strip::before, .gc .cta-strip::after {
    content: ''; position: absolute; border-radius: 50%; filter: blur(70px); pointer-events: none;
  }
  .gc .cta-strip::before { width: 380px; height: 380px; top: -140px; right: -80px; background: rgba(16,185,129,.22); }
  .gc .cta-strip::after { width: 300px; height: 300px; bottom: -120px; left: -60px; background: rgba(52,211,153,.14); }
  .gc .cta-inner { position: relative; z-index: 1; }
  .gc .cta h2 {
    font-family: var(--serif); font-weight: 400; font-size: clamp(2.2rem, 4.4vw, 3.5rem);
    line-height: 1.08; letter-spacing: -1.3px; margin-bottom: 18px;
  }
  .gc .cta h2 em { color: var(--em-lt); }
  .gc .cta p { font-size: 16px; color: rgba(255,255,255,.6); max-width: 480px; margin: 0 auto 38px; line-height: 1.7; }
  .gc .cta-btns { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }
  .gc .btn-white { background: #fff; color: var(--ink); box-shadow: 0 10px 28px rgba(0,0,0,.2); }
  .gc .btn-white:hover { background: var(--sand); transform: translateY(-2px); }
  .gc .btn-white svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; }
  .gc .btn-outline { color: rgba(255,255,255,.8); border: 1.5px solid rgba(255,255,255,.2); background: transparent; }
  .gc .btn-outline:hover { border-color: rgba(255,255,255,.45); color: #fff; }

  /* ── FOOTER ── */
  .gc .footer { border-top: 1px solid var(--border); padding: 36px 0; }
  .gc .footer .wrap { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
  .gc .footer-copy { font-size: 13px; color: var(--muted); }
  .gc .footer-links { display: flex; gap: 22px; }
  .gc .footer-links a { font-size: 13px; color: var(--muted); text-decoration: none; transition: color .2s; }
  .gc .footer-links a:hover { color: var(--ink); }

  /* ── REVEAL ── */
  .gc .reveal { opacity: 0; transform: translateY(18px); transition: opacity .7s ease, transform .7s ease; }
  .gc .reveal.in { opacity: 1; transform: none; }

  /* ── RESPONSIVE ── */
  @media (max-width: 960px) {
    .gc .nav-links { display: none; }
    .gc .hero-inner { grid-template-columns: 1fr; gap: 56px; }
    .gc .hero-visual { height: 460px; max-width: 520px; margin: 0 auto; width: 100%; }
    .gc .span-4, .gc .span-3 { grid-column: span 6; }
    .gc .span-2 { grid-column: span 3; }
    .gc .steps { grid-template-columns: 1fr; }
  }
  @media (max-width: 640px) {
    .gc .nav-actions .btn-ghost { display: none; }
    .gc .hero { padding-top: 116px; }
    .gc .hero-visual { height: 470px; }
    .gc .fc-1 { width: 260px; }
    .gc .fc-2 { width: 250px; right: 0; top: 200px; }
    .gc .fc-3 { display: none; }
    .gc .span-2 { grid-column: span 6; }
    .gc .hero-actions .btn-lg, .gc .hero-actions .btn-soft { width: 100%; }
    .gc .cta-btns .btn-lg { width: 100%; }
    .gc .footer .wrap { flex-direction: column; align-items: flex-start; }
    @keyframes bob { 0%,100% { transform: none; } }
  }
  @media (prefers-reduced-motion: reduce) {
    .gc .fc-1, .gc .fc-2, .gc .fc-3, .gc .eyebrow-dot { animation: none; }
    .gc .reveal { opacity: 1; transform: none; transition: none; }
  }
`;

export default function HomePage() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            io.unobserve(en.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    document.querySelectorAll('.gc .reveal').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="gc">
      <style>{CSS}</style>

      {/* NAV */}
      <nav className="nav">
        <a href="/" className="logo">
          <div className="logo-mark">
            <img src="/icons/icon-512.png" alt="GrowCliento" />
          </div>
          <span className="logo-text">GrowCliento</span>
        </a>
        <div className="nav-links">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
        </div>
        <div className="nav-actions">
          <Link href="/login" className="btn btn-ghost">Sign in</Link>
          <Link href="/register" className="btn btn-dark">
            Get started
            <svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
          </Link>
        </div>
      </nav>

      {/* HERO */}
      <header className="hero">
        <div className="hero-grid" />
        <div className="hero-glow" />

        <div className="hero-inner">
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              Built for Indian real estate realtors
            </span>

            <h1>
              Close more deals.
              <br />
              <em>Lose fewer leads.</em>
            </h1>

            <p className="hero-sub">
              GrowCliento is a software tool that picks up your WhatsApp group listings automatically, removes duplicates, and helps your whole firm save time and work more efficiently — without the chaos.
            </p>

            <div className="hero-actions">
              <Link href="/register" className="btn btn-dark btn-lg">
                Start free trial
                <svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
              </Link>
              <Link href="/login" className="btn-soft">Sign in to dashboard</Link>
            </div>

            <div className="trust">
              <span><svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" />
              </svg>WhatsApp auto-ingestion</span>
              <span><svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" /></svg>Property deduplication</span>
              <span><svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" /></svg>Client share portal</span>
              <span><svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" /></svg>Deal pipeline tracking</span>
            </div>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="float-card fc-1">
              <div className="fc-head">
                <div className="fc-ico"><svg viewBox="0 0 24 24"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg></div>
                <div>
                  <div className="fc-title">New listing ingested</div>
                  <div className="fc-sub">From WhatsApp · Sharma Realty</div>
                </div>
              </div>
              <div className="fc-body">3 BHK Apartment, Sector 62, Noida · ₹85L</div>
              <span className="tag">Added automatically</span>
            </div>

            <div className="float-card fc-2">
              <div className="fc-head">
                <div className="fc-ico"><svg viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg></div>
                <div>
                  <div className="fc-title">Duplicate merged</div>
                  <div className="fc-sub">5 posts → 1 property</div>
                </div>
              </div>
              <div className="match-bar"><i /></div>
              <span className="tag">Match confidence 92%</span>
            </div>

            <div className="float-card fc-3">
              <div className="fc-head">
                <div className="fc-ico"><svg viewBox="0 0 24 24"><path d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg></div>
                <div>
                  <div className="fc-title">Shared with client</div>
                  <div className="fc-sub">Opened just now</div>
                </div>
              </div>
              <span className="tag warn">Follow-up due today</span>
            </div>
          </div>
        </div>
      </header>

      {/* FEATURES */}
      <section className="features" id="features">
        <div className="wrap">
          <div className="features-head reveal">
            <div>
              <div className="kicker">Features</div>
              <h2 className="h2">
                Everything a realtor firm needs.
                <br />
                <em>Nothing they don&apos;t.</em>
              </h2>
            </div>
            <p className="lead">Built for how Indian realtors actually work: WhatsApp groups, shared listings and competitive clients.</p>
          </div>

          <div className="bento">
            <div className="card dark span-4 reveal">
              <div className="ico"><svg viewBox="0 0 24 24"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg></div>
              <div className="c-title">WhatsApp auto-ingestion</div>
              <p className="c-desc">Connect your WhatsApp groups. GrowCliento reads every listing message and adds it to your account automatically, so there is no manual entry to do.</p>
            </div>

            <div className="card span-2 reveal">
              <div className="c-num">01</div>
              <div className="ico"><svg viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg></div>
              <div className="c-title">AI deduplication</div>
              <p className="c-desc">Same property posted by five realtors? It is merged into one record.</p>
            </div>

            <div className="card span-3 reveal">
              <div className="ico"><svg viewBox="0 0 24 24"><path d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg></div>
              <div className="c-title">Client share portal</div>
              <p className="c-desc">Send clients a clean property selection page. They browse, mark interest, and you get notified, without WhatsApp chaos.</p>
            </div>

            <div className="card span-3 reveal">
              <div className="ico"><svg viewBox="0 0 24 24"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg></div>
              <div className="c-title">Deal pipeline</div>
              <p className="c-desc">Track every deal from initiated to completed, including multi-firm commission chains and a full activity timeline.</p>
            </div>

            <div className="card span-2 reveal">
              <div className="c-num">04</div>
              <div className="ico"><svg viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></div>
              <div className="c-title">Property media</div>
              <p className="c-desc">Photos and videos on every listing, uploaded or ingested from WhatsApp.</p>
            </div>

            <div className="card span-4 reveal">
              <div className="ico"><svg viewBox="0 0 24 24"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg></div>
              <div className="c-title">Multi-realtor workspace</div>
              <p className="c-desc">Add your whole team. Role-based access, shared listings and individual lead ownership, built for how firms operate.</p>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="how" id="how">
        <div className="wrap">
          <div className="kicker reveal">How it works</div>
          <h2 className="h2 reveal">
            Three steps. <em>Then it runs itself.</em>
          </h2>

          <div className="steps">
            <div className="step reveal">
              <div className="step-no">1</div>
              <h3>Connect your groups</h3>
              <p>Link the WhatsApp groups where listings already flow. Nothing changes for your team.</p>
            </div>
            <div className="step reveal">
              <div className="step-no">2</div>
              <h3>Listings sort themselves</h3>
              <p>Each post is read, structured and matched against duplicates, so you see one clean list.</p>
            </div>
            <div className="step reveal">
              <div className="step-no">3</div>
              <h3>Share and close</h3>
              <p>Send curated selections to clients and follow each deal through to completion.</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="cta">
        <div className="wrap">
          <div className="cta-strip reveal">
            <div className="cta-inner">
              <h2>
                Your next deal is
                <br />
                <em>already in your WhatsApp.</em>
              </h2>
              <p>Stop losing listings in group chats. Connect GrowCliento and let the app sort, match and track them for you.</p>
              <div className="cta-btns">
                <Link href="/register" className="btn btn-white btn-lg">
                  Start free trial
                  <svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
                </Link>
                <Link href="/login" className="btn btn-outline btn-lg">Sign in</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="footer">
        <div className="wrap">
          <div className="footer-copy">© 2026 GrowCliento · Built for Indian real estate realtors</div>
          <div className="footer-links">
            <Link href="/login">Sign in</Link>
            <Link href="/register">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}