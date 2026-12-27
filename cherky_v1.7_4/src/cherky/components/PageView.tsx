import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import type { Engine } from "../lib/engine";
import { CARD_COLORS, COLORS, FONT_SNAPS, MAX_FONT, MIN_FONT, VIVID_COLORS, contrastWith, textColorFor } from "../lib/theme";
import { keyboardHeight } from "../lib/keyboard";
import { t, useLang } from "../lib/i18n";
import { metrics, safe, useCompact } from "../lib/ui";
import { PieSlices } from "./ColorWheel";

interface Props {
  engine: Engine;
  onChange: () => void;
  /** the copy button: the text of the page goes on the clipboard (the app says "Copied") */
  onCopy: () => void;
  /** the delete question was answered with yes: the page is thrown away */
  onDelete: () => void;
  /** the page was just made (the circle has opened into it): the text box takes the keyboard */
  autoFocus: boolean;
}

/** the colour of the text on a page of this colour (the same rule as the text of a card) */
export const pageInk = (color: string) => textColorFor(color);

const sv = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;
const icon = (children: ReactNode, size: number, sw = 1.8) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...sv} strokeWidth={sw} aria-hidden>
    {children}
  </svg>
);

/* the text-size slider: the same thin pill as the one under a card's buttons — only the track and a round handle, gently magnetic to the
   three marked sizes (see FontSlider) */
const END = 10;
const HOLD = 3;
const PULL = 8;
const pull = (d: number): number => {
  const a = Math.abs(d);
  if (a >= PULL) return d;
  if (a <= HOLD) return 0;
  return Math.sign(d) * (a - HOLD) * (PULL / (PULL - HOLD));
};

interface SliderProps {
  value: number;
  ink: string;
  panel: string;
  width: number;
  height: number;
  bottom: string;
  onValue: (v: number) => void;
  onSnap: () => void;
  onSliding: (on: boolean) => void;
}

function PageFontSlider({ value, ink, panel, width, height, bottom, onValue, onSnap, onSliding }: SliderProps) {
  const drag = useRef<number | null>(null);
  const latched = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const trackW = width - END * 2;
  const span = MAX_FONT - MIN_FONT;
  const k = (value - MIN_FONT) / span;
  const at = (v: number) => ((v - MIN_FONT) / span) * trackW;

  const apply = (clientX: number) => {
    const left = (box.current?.getBoundingClientRect().left ?? 0) + END;
    const px = Math.min(trackW, Math.max(0, clientX - left));
    let near = FONT_SNAPS[0];
    for (const s of FONT_SNAPS) if (Math.abs(px - at(s)) < Math.abs(px - at(near))) near = s;
    const d = px - at(near);
    if (Math.abs(d) <= HOLD) {
      if (latched.current !== near) {
        latched.current = near;
        onSnap();
      }
    } else if (Math.abs(d) > PULL) latched.current = null;
    onValue(MIN_FONT + ((at(near) + pull(d)) / trackW) * span);
  };
  const end = () => {
    if (drag.current === null) return;
    drag.current = null;
    latched.current = null;
    onSliding(false);
  };

  return (
    <div
      ref={box}
      data-ui
      data-page-font
      role="slider"
      aria-label={t("Text size")}
      aria-valuemin={MIN_FONT}
      aria-valuemax={MAX_FONT}
      aria-valuenow={value}
      className="page-in fixed touch-none select-none"
      style={{
        left: "50%",
        marginLeft: -width / 2,
        bottom,
        width,
        height,
        borderRadius: 999,
        border: `1.3px solid ${ink}`,
        background: panel,
        boxShadow: "0 8px 18px -10px rgba(71,68,64,0.45)",
        color: ink,
        cursor: "ew-resize",
        zIndex: 3,
      }}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        drag.current = e.pointerId;
        latched.current = FONT_SNAPS.includes(value) ? value : null;
        onSliding(true);
        apply(e.clientX);
      }}
      onPointerMove={(e) => {
        if (drag.current === e.pointerId) apply(e.clientX);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <div aria-hidden className="pointer-events-none absolute" style={{ left: END, width: trackW, top: "50%", height: 2, marginTop: -1, borderRadius: 2, background: ink, opacity: 0.25 }} />
      <div aria-hidden className="pointer-events-none absolute" style={{ left: END, width: trackW * k, top: "50%", height: 2, marginTop: -1, borderRadius: 2, background: ink, opacity: 0.8 }} />
      {FONT_SNAPS.map((s) => (
        <div
          key={s}
          aria-hidden
          className="pointer-events-none absolute"
          style={{ left: END + at(s) - 2.5, top: "50%", width: 5, height: 5, marginTop: -2.5, borderRadius: 999, background: ink, boxShadow: `0 0 0 1.5px ${panel}`, opacity: s <= value ? 1 : 0.55 }}
        />
      ))}
      <div
        aria-hidden
        className="pointer-events-none absolute"
        style={{ left: END + trackW * k - 9, top: "50%", width: 18, height: 18, marginTop: -9, borderRadius: 999, background: ink, boxShadow: `0 0 0 3px ${panel}` }}
      />
    </div>
  );
}

/**
 * A PAGE: not a card, a whole sheet. It fills the screen in the colour of the circle that opened it, and everything on it is text — there is
 * nothing here that belongs to cards (no making, moving, selecting, linking or grouping). The round buttons of the app's corners, the
 * board's title and the panel stay over it, as they are on a board.
 *
 * At the bottom, above the phone's keyboard when it is up, is the page's button bar:
 *   delete (asks first) · colour · text size · copy the text
 */
export default function PageView({ engine, onChange, onCopy, onDelete, autoFocus }: Props) {
  useLang();
  const compact = useCompact();
  const u = metrics(compact);
  const sa = safe(u.edge);
  const page = engine.page;
  const areaRef = useRef<HTMLTextAreaElement>(null);
  /** the question "delete this page?" is open: the bar holds ✕ and ✓ */
  const [asking, setAsking] = useState(false);
  /** the colours of a page are open (and whether they are the bright ones) */
  const [picking, setPicking] = useState(false);
  const [bright, setBright] = useState(false);
  /** the text-size slider is open, and a finger is on its handle (the rest of the bar steps aside meanwhile) */
  const [sizing, setSizing] = useState(false);
  const [sliding, setSliding] = useState(false);
  /** how much of the screen the phone's keyboard covers */
  const [kb, setKb] = useState(0);
  const [vw, setVw] = useState(() => (typeof window === "undefined" ? 360 : window.innerWidth));

  // the keyboard: the bar rides on top of it
  useEffect(() => {
    const upd = () => {
      setKb(Math.round(keyboardHeight()));
      setVw(window.innerWidth);
    };
    const vv = window.visualViewport;
    const vk = (navigator as Navigator & { virtualKeyboard?: EventTarget }).virtualKeyboard;
    vv?.addEventListener("resize", upd);
    vv?.addEventListener("scroll", upd);
    vk?.addEventListener("geometrychange", upd);
    window.addEventListener("resize", upd);
    upd();
    return () => {
      vv?.removeEventListener("resize", upd);
      vv?.removeEventListener("scroll", upd);
      vk?.removeEventListener("geometrychange", upd);
      window.removeEventListener("resize", upd);
    };
  }, []);

  // a page that was just made takes the keyboard at once
  useEffect(() => {
    if (!autoFocus) return;
    const id = window.setTimeout(() => areaRef.current?.focus({ preventScroll: true }), 40);
    return () => window.clearTimeout(id);
  }, [autoFocus]);

  // the keyboard came up or went away while the end of the text is being written: the end stays in sight
  useLayoutEffect(() => {
    const ta = areaRef.current;
    if (ta && document.activeElement === ta && ta.selectionStart === ta.value.length) ta.scrollTop = ta.scrollHeight;
  }, [kb]);

  // the archive's search of "only this page": a paragraph was chosen — the text goes to where it starts
  useEffect(() => {
    const go = (e: Event) => {
      const ta = areaRef.current;
      const pos = Number((e as CustomEvent).detail);
      if (!ta || !Number.isFinite(pos)) return;
      const at = Math.max(0, Math.min(ta.value.length, pos));
      const ratio = ta.value.length ? at / ta.value.length : 0;
      ta.scrollTop = Math.max(0, ratio * ta.scrollHeight - ta.clientHeight / 3);
      try {
        ta.setSelectionRange(at, at);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("cherky:page-go", go);
    return () => window.removeEventListener("cherky:page-go", go);
  }, []);

  if (!page) return null;

  const fill = page.color;
  const ink = pageInk(fill);
  // (the buttons' line and icon: the colour of the app's card palette that stands out best from the page, as on a card's own bar)
  const barInk = contrastWith([fill]);
  const panel = engine.dark ? "#26262a" : "#ffffff";
  const btn = u.drop;
  const gap = compact ? 8 : 10;
  const kbUp = kb > 0;
  // (the bar rides 12 px over the keyboard; with no keyboard it sits where the corner buttons sit, clear of the home bar)
  const barBottom: string = kbUp ? `${kb + 12}px` : sa.bottom;
  const above = `calc(${barBottom} + ${btn + 12}px)`; // (where the colours / the slider sit: right over the bar)
  const headerH = `calc(${sa.top} + ${2 * u.btn + u.gap + 10}px)`;
  const textBottom = `calc(${barBottom} + ${btn + 16}px)`;
  const side = `max(${compact ? 22 : 32}px, env(safe-area-inset-left))`;
  const sideR = `max(${compact ? 22 : 32}px, env(safe-area-inset-right))`;

  const ring: CSSProperties = { background: fill, color: barInk, border: `1.3px solid ${barInk}`, width: btn, height: btn };
  const keep = (e: ReactMouseEvent) => e.preventDefault(); // (a press on a button must not take the keyboard from the text)
  const bt = "flex shrink-0 items-center justify-center rounded-full transition-transform active:scale-95";
  const ic = compact ? 16 : 18;

  const ask = () => {
    setPicking(false);
    setSizing(false);
    setAsking(true);
  };

  // the colours: circles of the card palette (or the bright ones), then the wheel that swaps them — the very circles of a card's colour bar
  const palette = bright ? VIVID_COLORS : CARD_COLORS;
  const sd = compact ? 26 : 30;
  const pickerRow = picking && !asking && (
    <div
      data-ui
      data-page-colors
      role="group"
      aria-label={t("Change colour")}
      className="page-in fixed flex items-center justify-center"
      style={{ left: 0, right: 0, bottom: above, gap: compact ? 12 : 14, zIndex: 3 }}
    >
      {palette.map((c) => {
        const chosen = fill === c;
        return (
          <button
            key={`${bright}${c}`}
            type="button"
            data-page-colour={c}
            aria-label={t("Colour {color}", { color: c })}
            title={t("Colour {color}", { color: c })}
            aria-pressed={chosen}
            onMouseDown={keep}
            onClick={() => {
              engine.setPageColor(c);
              if (!bright) setPicking(false);
              onChange();
            }}
            className="hit-pad rounded-full transition-[box-shadow] duration-200"
            style={{ position: "relative", width: sd, height: sd, background: c, boxShadow: `inset 0 0 0 1px rgba(71,68,64,0.4), 0 0 0 2px ${fill}${chosen ? `, 0 0 0 4px ${barInk}` : ""}` }}
          />
        );
      })}
      <button
        type="button"
        data-page-wheel
        aria-label={bright ? t("Back to the usual colours") : t("Bright colours")}
        title={bright ? t("Back to the usual colours") : t("Bright colours")}
        aria-pressed={bright}
        onMouseDown={keep}
        onClick={() => setBright((b) => !b)}
        className="hit-pad overflow-hidden rounded-full"
        style={{ position: "relative", width: sd, height: sd, boxShadow: `inset 0 0 0 1px rgba(71,68,64,0.4), 0 0 0 2px ${fill}${bright || !CARD_COLORS.includes(fill) ? `, 0 0 0 4px ${barInk}` : ""}` }}
      >
        <PieSlices colors={bright ? CARD_COLORS : VIVID_COLORS} size={sd} />
      </button>
    </div>
  );

  const sliderW = Math.min(240, Math.max(160, vw - 2 * 28));
  const rootStyle = { background: fill, color: ink, "--page-sel": ink === COLORS.ink ? "rgba(23,23,25,0.2)" : "rgba(216,213,204,0.3)" } as CSSProperties;

  return (
    <div
      data-ui
      data-page
      className="fixed inset-0 z-[40]"
      style={rootStyle}
      // (the page is not the board: nothing that is pressed here is a press on the board)
      onWheel={(e) => e.stopPropagation()}
    >
      <textarea
        ref={areaRef}
        data-page-text
        aria-label={t("Page")}
        placeholder={t("Write here…")}
        dir="auto"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="sentences"
        value={page.text}
        onChange={(e) => {
          engine.setPageText(e.target.value);
          onChange();
        }}
        onFocus={() => {
          // (writing again puts the colours and the slider away)
          setPicking(false);
          setSizing(false);
        }}
        className="page-text page-in absolute m-0 block resize-none border-0 bg-transparent outline-none"
        style={{
          left: 0,
          right: 0,
          top: headerH,
          bottom: textBottom,
          paddingLeft: side,
          paddingRight: sideR,
          paddingTop: 4,
          paddingBottom: 12,
          fontSize: page.fontSize,
          lineHeight: 1.55,
          color: ink,
          caretColor: ink,
          overflowY: "auto",
          overscrollBehavior: "contain",
          // (a text box is a scroll container of its own: the board's "touch-action: none" does not reach it)
          touchAction: "pan-y",
          WebkitUserSelect: "text",
          userSelect: "text",
        }}
      />

      {/* the question, over the bar */}
      {asking && (
        <div role="alert" data-ui className="page-in fixed text-center text-[12px] font-medium" style={{ left: 0, right: 0, bottom: above, color: barInk, zIndex: 3 }}>
          {t("Delete this page?")}
        </div>
      )}

      {pickerRow}

      {sizing && !asking && (
        <PageFontSlider
          value={page.fontSize}
          ink={barInk}
          panel={panel}
          width={sliderW}
          height={compact ? 30 : 34}
          bottom={above}
          onValue={(v) => {
            engine.setPageFont(v);
            onChange();
          }}
          onSnap={() => engine.sound?.("snap")}
          onSliding={setSliding}
        />
      )}

      {/* THE PAGE'S BUTTON BAR: at the bottom, above the keyboard while it is up */}
      <div
        data-ui
        data-page-bar
        role="toolbar"
        aria-label={t("Page")}
        dir="ltr"
        className="page-in fixed flex items-center justify-center"
        style={{
          left: 0,
          right: 0,
          bottom: barBottom,
          gap,
          zIndex: 3,
          opacity: sliding ? 0 : 1,
          pointerEvents: sliding ? "none" : "auto",
          transition: "opacity .12s ease",
        }}
      >
        {asking ? (
          <>
            <button type="button" data-page-action="no" aria-label={t("Cancel")} title={t("Cancel")} onMouseDown={keep} onClick={() => setAsking(false)} className={bt} style={ring}>
              {icon(<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />, ic, 2.2)}
            </button>
            <button
              type="button"
              data-page-action="yes"
              aria-label={t("Confirm delete")}
              title={t("Confirm delete")}
              onMouseDown={keep}
              onClick={() => {
                setAsking(false);
                onDelete();
              }}
              className={bt}
              style={ring}
            >
              {icon(<path d="M5 12.5l4.5 4.5L19 7.5" />, ic, 2.2)}
            </button>
          </>
        ) : (
          <>
            <button type="button" data-page-action="trash" aria-label={t("Delete")} title={t("Delete")} onMouseDown={keep} onClick={ask} className={bt} style={ring}>
              {icon(<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" />, ic)}
            </button>
            <button
              type="button"
              data-page-action="color"
              aria-label={t("Change colour")}
              title={t("Change colour")}
              aria-expanded={picking}
              onMouseDown={keep}
              onClick={() => {
                setSizing(false);
                setBright(false);
                setPicking((p) => !p);
              }}
              className={bt}
              style={ring}
            >
              {icon(<path d="M12 3.2c3.5 4.3 5.8 7.4 5.8 10.4a5.8 5.8 0 0 1-11.6 0c0-3 2.3-6.1 5.8-10.4z" />, ic)}
            </button>
            <button
              type="button"
              data-page-action="font"
              aria-label={t("Text size")}
              title={t("Text size")}
              aria-expanded={sizing}
              onMouseDown={keep}
              onClick={() => {
                setPicking(false);
                setSizing((s) => !s);
              }}
              className={bt}
              style={ring}
            >
              {icon(<path d="M5 19.5L12 4.5l7 15M8 14.2h8" />, ic, 2)}
            </button>
            <button type="button" data-page-action="copy" aria-label={t("Copy the text")} title={t("Copy the text")} onMouseDown={keep} onClick={onCopy} className={bt} style={ring}>
              {icon(
                <>
                  <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="3" />
                  <path d="M15.5 8.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v5.5a3 3 0 0 0 3 3h1.5" />
                </>,
                ic,
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
