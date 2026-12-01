"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./ui";

/**
 * Hero demo: a Telegram group where a command types itself, the bot posts its card, and the card
 * changes state as the payment lands. Card wording follows the bot's real cards. Example content.
 */
interface Scene {
  tab: string;
  caption: string;
  context?: { from: string; text: string };
  command: string;
  card: (done: boolean) => ReactNode;
  after?: ReactNode;
}

function Btn({ children }: { children: ReactNode }) {
  return <div className="tg-btn">{children}</div>;
}

const SCENES: Scene[] = [
  {
    tab: "/pay name",
    caption: "Pay a QIE ID. The card shows who you're paying before anyone signs.",
    command: "/pay yourname.qie 10 QIE dinner",
    card: (done) => (
      <div className="card-lines">
        <b>💸 Payment</b>
        <span>From: @alice</span>
        <span>To: <b>yourname.qie</b></span>
        <span><span className="ok">✅ Verified</span> · Trust 72/100 (Strong)</span>
        <span>Amount: <b>10 QIE</b> · For: dinner</span>
        {done ? (
          <>
            <span className="status ok">✅ Paid by @alice</span>
            <div className="tg-btns"><Btn>View transaction</Btn></div>
          </>
        ) : (
          <div className="tg-btns"><Btn>Pay 10 QIE</Btn></div>
        )}
      </div>
    ),
  },
  {
    tab: "/pay @handle",
    caption: "No QIE ID yet? The money waits in escrow until they claim it with a free one.",
    command: "/pay @rahul 5 USDT welcome",
    card: (done) => (
      <div className="card-lines">
        <b>💸 Payment</b>
        <span>To: <b>@rahul</b> · no QIE ID linked yet</span>
        <span>Amount: <b>5 USDT</b> · For: welcome</span>
        {done ? (
          <>
            <span className="status">🔒 Waiting for @rahul to claim</span>
            <div className="tg-btns"><Btn>Claim 5 USDT</Btn></div>
          </>
        ) : (
          <>
            <span className="note">🔒 Held in escrow until @rahul claims it with a free QIE ID. Unclaimed after 14 days? You can take it back.</span>
            <div className="tg-btns"><Btn>Pay 5 USDT</Btn></div>
          </>
        )}
      </div>
    ),
    after: <span>🎉 @rahul claimed their payment and joined QIEPay with a new QIE ID.</span>,
  },
  {
    tab: "/split",
    caption: "Split a bill. The card ticks people off as they pay their share.",
    command: "/split 1200 QIE @ana @ben @chloe villa",
    card: (done) => (
      <div className="card-lines">
        <b>🧾 Split · villa</b>
        <span>Organiser: @alice → <b>yourname.qie</b></span>
        <span>Total: 1,200 QIE · 4 people · <b>300 QIE each</b></span>
        <div className="share-row"><span>✅ @ana</span><span>300 QIE</span></div>
        <div className="share-row"><span>{done ? "✅" : "⏳"} @ben</span><span>300 QIE</span></div>
        <div className="share-row"><span>{done ? "✅" : "⏳"} @chloe</span><span>300 QIE</span></div>
        {done ? <span className="status ok">✅ Everyone has paid</span> : <div className="tg-btns"><Btn>Pay my share (300 QIE)</Btn></div>}
      </div>
    ),
  },
  {
    tab: "/tip",
    caption: "Reply to any message to tip its author.",
    context: { from: "Ben", text: "Fixed it: retry the RPC with a fallback list." },
    command: "/tip 2",
    card: (done) => (
      <div className="card-lines">
        <b>🎁 Tip</b>
        <span>To: <b>@ben</b> · <span className="ok">✅ Verified</span> · Trust 64/100 (Trusted)</span>
        <span>Amount: <b>2 QIE</b></span>
        {done ? <span className="status ok">✅ Paid by @alice</span> : <div className="tg-btns"><Btn>Pay 2 QIE</Btn></div>}
      </div>
    ),
  },
];

type Phase = "typing" | "card" | "done" | "after";

export function Demo({ botUsername }: { botUsername: string }) {
  const [scene, setScene] = useState(0);
  const [phase, setPhase] = useState<Phase>("done"); // complete at rest
  const [typed, setTyped] = useState(SCENES[0]!.command.length);
  const [auto, setAuto] = useState(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  function play(i: number) {
    clear();
    const s = SCENES[i]!;
    setScene(i);
    if (reduced) {
      setTyped(s.command.length);
      setPhase(s.after ? "after" : "done");
      return;
    }
    setTyped(0);
    setPhase("typing");
    let t = 250;
    for (let c = 1; c <= s.command.length; c++) {
      later(t, () => setTyped(c));
      t += 38 + (s.command[c - 1] === " " ? 40 : 0);
    }
    later(t + 350, () => setPhase("card"));
    later(t + 2300, () => setPhase("done"));
    if (s.after) later(t + 3900, () => setPhase("after"));
  }

  // Auto-advance through the scenes until the visitor picks one.
  useEffect(() => {
    if (!auto || reduced) return;
    const id = setTimeout(() => play((scene + 1) % SCENES.length), phase === "typing" ? 99999 : 4200);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, scene, phase === "done" || phase === "after"]);

  useEffect(() => clear, []);

  const s = SCENES[scene]!;
  const sent = phase !== "typing";

  return (
    <div className="demo" aria-label="Example of QIEPay in a Telegram group">
      <div className="demo-window">
        <div className="demo-top">
          <div className="demo-ava">QB</div>
          <div>
            <strong>QIE Builders</strong>
            <span>4,218 members · @{botUsername} is here</span>
          </div>
        </div>
        <div className="demo-chat" aria-live="polite">
          {s.context ? (
            <div className="msg other">
              <span className="from">{s.context.from}</span>
              {s.context.text}
            </div>
          ) : null}
          {sent ? (
            <div key={`cmd-${scene}`} className="msg me">
              {s.context ? <span className="reply">{s.context.from}: {s.context.text.slice(0, 28)}…</span> : null}
              <span className="cmdl">{s.command}</span>
            </div>
          ) : null}
          {phase === "card" || phase === "done" || phase === "after" ? (
            <div key={`card-${scene}`} className="msg bot">
              <span className="from">QIEPay</span>
              {s.card(phase !== "card")}
            </div>
          ) : null}
          {phase === "after" && s.after ? (
            <div key={`after-${scene}`} className="msg bot">
              <span className="from">QIEPay</span>
              {s.after}
            </div>
          ) : null}
        </div>
        <div className="demo-input">
          <div className="demo-field">
            {phase === "typing" ? (
              <>
                {s.command.slice(0, typed)}
                <span className="caret" />
              </>
            ) : (
              <span className="ph">Message</span>
            )}
          </div>
          <span className="demo-send" aria-hidden="true"><Icon name="send" size={16} /></span>
        </div>
      </div>
      <div className="demo-tabs" role="tablist" aria-label="Commands">
        {SCENES.map((sc, i) => (
          <button
            key={sc.tab}
            role="tab"
            aria-selected={i === scene}
            className="demo-tab"
            onClick={() => {
              setAuto(false);
              play(i);
            }}
          >
            {sc.tab}
          </button>
        ))}
      </div>
      <p className="demo-caption">{s.caption} <span className="mono">Example.</span></p>
    </div>
  );
}
