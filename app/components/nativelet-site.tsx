"use client";

import { Fragment, useState, useRef, useEffect } from "react";
import {
  motion,
  AnimatePresence,
  MotionConfig,
  useReducedMotion,
} from "framer-motion";
import {
  ArrowUpRight,
  Github,
  Play,
  Pause,
  Check,
  Copy,
  Code2,
  Layers,
  Star,
} from "lucide-react";
import { HeroShowcase } from "./hero-showcase";
import { WhatYouGet } from "./what-you-get";
import { Faq } from "./faq";
import { Sponsor, SPONSOR_URL } from "./sponsor";
import { PreviewRail } from "./preview-rail";
import { MorphCapsule, CAPSULE_STATES, type CapsuleState } from "./morph-capsule";
import { LiquidTabsPreview } from "./liquid-tabs";
import { ToastStackPreview } from "./toast-stack";
import { SwipeRowPreview } from "./swipe-row";
import { StackedCarouselPreview } from "./stacked-carousel";
import { GooeyMenuPreview } from "./gooey-menu";
import { RippleRevealPreview } from "./ripple-reveal";
import { ScrubChartPreview } from "./scrub-chart";
import { GlassLensPreview } from "./glass-lens";
import { DragToSortPreview } from "./drag-to-sort";
import { ExpandingCardPreview } from "./expanding-card";
import { PageCurlPreview } from "./page-curl";
import { OrbitQRPreview } from "./orbit-qr";
import { BlossomQRPreview } from "./blossom-qr";
import { LightPaintingPreview } from "./light-painting";
import { GenieDismissPreview } from "./genie-dismiss";
import { FoldedPassPreview } from "./folded-pass";
import { GLTransitionsPreview } from "./gl-transitions";
import { BubblePickerPreview } from "./bubble-picker";
import { MosaicGalleryPreview } from "./mosaic-gallery";
import { ClothBannerPreview } from "./cloth-banner";
import { FoggedGlassPreview } from "./fogged-glass";
import { CoinPreview } from "./coin";
import { CodeRevealPreview } from "./code-reveal";
import { RangeStackPreview } from "./range-stack";
import { PaperCrumplePreview } from "./paper-crumple";
import { GlassShatterPreview } from "./glass-shatter";
import { VoiceRecorderPreview } from "./voice-recorder";
import { CymaticsPreview } from "./cymatics";
import { NewtonsCradlePreview } from "./newtons-cradle";
import { BurnDismissPreview } from "./burn-dismiss";
import { DiceTrayPreview } from "./dice-tray";
import { OrigamiFoldPreview } from "./origami-fold";
import { RouletteWheelPreview } from "./roulette-wheel";
import { TearTicketPreview } from "./tear-ticket";
import { RubiksCubePreview } from "./rubiks-cube";
import { JengaTowerPreview } from "./jenga-tower";
import { CablePatchbayPreview } from "./patchbay";
import { SlingshotPreview } from "./slingshot";
import { LiquidRefreshPreview } from "./liquid-refresh";
import { SoapBubblePreview } from "./soap-bubble";
import { LavaLampPreview } from "./lava-lamp";
import { StormRodPreview } from "./storm-rod";
import { ForceChainsPreview } from "./force-chains";
import { MachConePreview } from "./mach-cone";
import { TensegrityTablePreview } from "./tensegrity-table";
import { BookshelfPreview } from "./bookshelf";
import { WineRackPreview } from "./wine-rack";
import { OrreryPreview } from "./orrery";
import { FittingRoomPreview } from "./fitting-room";
import { ScratchCardPreview } from "./scratch-card";
import { CameraAperturePreview } from "./camera-aperture";
import { WaitlistEnvelopePreview } from "./waitlist-envelope";
import { CardWalletPreview } from "./card-wallet";
import { TapeMeasurePreview } from "./tape-measure";
import { StirlingEnginePreview } from "./stirling-engine";
import { SeismographPreview } from "./seismograph";
import { WoodenDrawerPreview } from "./wooden-drawer";
import { CaliperPreview } from "./caliper";
import { CompassPreview } from "./compass";
import { GalileoThermometerPreview } from "./galileo-thermometer";
import { AddToBasketPreview } from "./add-to-basket";
import { SlideToConfirmPreview } from "./slide-confirm";
import { AnamorphicMirrorPreview } from "./anamorphic-mirror";
import { UploadMorphPreview } from "./upload-morph";
import { SchrodingerTankPreview } from "./schrodinger-tank";
import { PotteryWheelPreview } from "./pottery-wheel";
import { ZipperRevealPreview } from "./zipper-reveal";
import { GyroscopePreview } from "./gyroscope";
import { GaltonBoardPreview } from "./galton-board";
import { PinArtBoardPreview } from "./pin-art-board";
import { PlasmaGlobePreview } from "./plasma-globe";
import { VenomButtonPreview } from "./venom-button";
import { FlowFieldPreview } from "./flow-field";
import { MiniPlayerPreview } from "./mini-player";
import { MotionPathPreview } from "./motion-path-editor";
import { TimelineTrimPreview } from "./timeline-trim";
import { WheelTimePickerPreview } from "./wheel-time-picker";
import { PluckedStringsPreview } from "./plucked-strings";
import { SandHourglassPreview } from "./sand-hourglass";
import { PrismPreview } from "./prism";
import { BlackHoleLensPreview } from "./black-hole-lens";
import { ChaosPendulumPreview } from "./chaos-pendulum";
import { SplitFlapBoardPreview } from "./split-flap-board";
import { TextMorphPreview } from "./text-morph";
import { PinchGalleryPreview } from "./pinch-gallery";
import {
  COMPONENT_COUNT,
  FIELD_LABELS,
  FIELD_ORDER,
  META,
  type ComponentId,
} from "./component-registry";
import { SourceDropdown } from "./source-dropdown";
import styles from "../page.module.css";
import gallery from "./component-gallery.module.css";

const capsuleContent: Record<CapsuleState, React.ReactNode> = {
  idle: <span style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600 }}>Ready</span>,
  compact: <span style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "space-between", padding: "0 20px", fontSize: 13, fontWeight: 600 }}><span>Focus session</span><span>24:10</span></span>,
  expanded: <span style={{ display: "flex", height: "100%", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4 }}><span style={{ fontSize: 10, letterSpacing: 1.5, fontWeight: 700, color: "#9fc7b0" }}>FOCUS SESSION</span><span style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1.5, lineHeight: 1 }}>24:10</span><span style={{ fontSize: 12, color: "#9fc7b0" }}>Tap or drag to collapse</span></span>,
};
const REPO = "https://github.com/sandeepannandi/Nativelet";

/* Live star count from the public GitHub API, fetched fresh on every page load
   (no cache). Returns null until a real number arrives, and stays null if the
   request fails or is rate limited, so no number is ever invented. */
function useGithubStars() {
  const [stars, setStars] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("https://api.github.com/repos/sandeepannandi/Nativelet", {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const count = data?.stargazers_count;
        if (Number.isInteger(count) && count >= 0) setStars(count);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return stars;
}

function StarCount({ count }: { count: number }) {
  return (
    <span className={styles.stars} aria-hidden="true">
      <Star size={13} />
      {new Intl.NumberFormat("en", { notation: "compact" }).format(count)}
    </span>
  );
}

const footerItem = {
  hidden: { opacity: 0, y: 18 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } },
};
const footerLetter = {
  hidden: { y: "105%" },
  shown: { y: "0%", transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const } },
};
const studies = ["Focus", "Listen", "Move"] as const;
const sections = [
  {
    id: "focus",
    label: "Focus",
    description: "A quiet place to start.",
    href: "#rail-detail",
  },
  {
    id: "listen",
    label: "Listen",
    description: "A little rhythm in your day.",
    href: "#rail-detail",
  },
  {
    id: "move",
    label: "Move",
    description: "Room for a fresh perspective.",
    href: "#rail-detail",
  },
];

const capsuleDescriptions: Record<CapsuleState, string> = {
  idle: "No session running.",
  compact: "24 minutes left.",
  expanded: "24 minutes and 10 seconds left.",
};

/* Nine at a time, so the catalog opens as a landing page instead of a wall. */
const PAGE_SIZE = 9;

/* The first page is a curated landing set, not catalog order: the everyday app
   components people copy first, then one showpiece from each of the other
   fields, so the opening screen shows what the library covers. Everything after
   these nine keeps catalog order. */
const FEATURED: ComponentId[] = [
  "rail",
  "toast",
  "swipe",
  "glass",
  "lens",
  "lavalamp",
  "cardwallet",
  "pendulum",
  "galton",
];

type Tile = { id: ComponentId; description: string; node: React.ReactNode };

export default function NativeletSite({
  sources,
}: {
  sources: Record<ComponentId, { name: string; code: string }[]>;
}) {
  const reduce = useReducedMotion();
  const stars = useGithubStars();
  const slide = { type: "spring", stiffness: 300, damping: 30, mass: 0.9 } as const;
  const [active, setActive] = useState("focus");
  const [panel, setPanel] = useState<"preview" | "code">("preview");
  const [source, setSource] = useState(0);
  const [which, setWhich] = useState<ComponentId>("rail");
  const [capsule, setCapsule] = useState<CapsuleState>("idle");
  const list = sources[which];
  const meta = META[which];
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [paused, setPaused] = useState(false);
  const [query, setQuery] = useState("");
  const [field, setField] = useState(0);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [orientation, setOrientation] = useState<"vertical" | "horizontal">("vertical");
  const [dialogOpen,setDialogOpen]=useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const savedOverflow = useRef("");
  const closing = useRef(false);
  function openComponent(event: React.MouseEvent<HTMLButtonElement>, id: ComponentId, layout: "vertical" | "horizontal" = "vertical") {
    opener.current = event.currentTarget;
    setWhich(id);
    setSource(0);
    setCapsule("idle");
    setOrientation(layout);
    setPanel("preview");
    setActive("focus");
    setCopied(false);
    setCopyError(false);
    savedOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const modal = dialog.current;
    if (!modal) return;
    modal.showModal();
    setDialogOpen(true);
    const from = originTransform();
    if (from && modal.animate) {
      modal.animate(
        [{ transform: from, opacity: 0.2 }, { transform: "none", opacity: 1 }],
        { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  }
  function originTransform() {
    const modal = dialog.current;
    const source = opener.current;
    if (!modal || !source) return null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const card = source.getBoundingClientRect();
    const box = modal.open ? modal.getBoundingClientRect() : null;
    const width = box?.width || Math.min(960, window.innerWidth - 32);
    const height = box?.height || Math.min(720, window.innerHeight - 32);
    const left = box ? box.left : (window.innerWidth - width) / 2;
    const top = box ? box.top : (window.innerHeight - height) / 2;
    const dx = card.left + card.width / 2 - (left + width / 2);
    const dy = card.top + card.height / 2 - (top + height / 2);
    return `translate(${dx}px, ${dy}px) scale(${card.width / width}, ${card.height / height})`;
  }
  function closeComponent() {
    const modal = dialog.current;
    if (!modal || !modal.open || closing.current) return;
    const to = originTransform();
    if (!to || !modal.animate) {
      modal.close();
      return;
    }
    closing.current = true;
    modal.dataset.closing = "true";
    const animation = modal.animate(
      [{ transform: "none", opacity: 1 }, { transform: to, opacity: 0.2 }],
      { duration: 240, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "forwards" },
    );
    const done = () => {
      closing.current = false;
      delete modal.dataset.closing;
      animation.cancel();
      modal.close();
    };
    animation.onfinish = done;
    animation.oncancel = () => {
      closing.current = false;
      delete modal.dataset.closing;
    };
  }
  function afterClose() {
    setDialogOpen(false);
    document.body.style.overflow = savedOverflow.current;
    opener.current?.focus();
  }
  useEffect(() => () => {
    if (dialog.current?.open) document.body.style.overflow = savedOverflow.current;
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(list[source].code);
      setCopied(true);
      setCopyError(false);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  }
  /* Every tile in catalog order. Each one carries the id it opens and the line
     it shows, so the grid, the search and the field filter all read one list. */
  const tiles: Tile[] = [
    {
      id: "rail",
      description: "Vertical and horizontal navigation · switch inside",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "rail")} aria-haspopup="dialog" aria-label="Open Preview Rail web preview">
        <div className={gallery.study} aria-hidden="true">
          <div className={gallery.miniRail}>
            {[0, 1, 2].map((tick) => <span key={tick} className={gallery.tick} />)}
          </div>
          <div className={gallery.miniCard}><span>A LITTLE CLARITY</span><strong>One thing at a time.</strong></div>
        </div>
        <div className={gallery.caption}>
          <div><span className={gallery.label}>WEB PREVIEW · 01</span><strong>Preview Rail</strong><small>Vertical and horizontal navigation · switch inside</small></div>
          <ArrowUpRight size={20} aria-hidden="true" />
        </div>
      </button>
      ),
    },
    {
      id: "capsule",
      description: "Idle, compact and expanded · tap or drag inside",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "capsule")} aria-haspopup="dialog" aria-label="Open Morph Capsule web preview">
        <div className={gallery.study} aria-hidden="true">
          <div className={gallery.miniCapsule}><span>Focus session</span><strong>24:10</strong></div>
        </div>
        <div className={gallery.caption}>
          <div><span className={gallery.label}>WEB PREVIEW · 02</span><strong>Morph Capsule</strong><small>Idle, compact and expanded · tap or drag inside</small></div>
          <ArrowUpRight size={20} aria-hidden="true" />
        </div>
      </button>
      ),
    },
    {
      id: "toast",
      description: "Queue, swipe, pause and undo · feedback that feels right",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "toast")} aria-haspopup="dialog" aria-label="Open Toast Stack web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniToasts}><span>✓ Saved to collection <b>Undo</b></span><span>A little less to carry.</span></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 03</span><strong>Toast Stack</strong><small>Queue, swipe, pause and undo · feedback that feels right</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "glass",
      description: "A floating tab bar · native iOS glass with fallbacks",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "glass")} aria-haspopup="dialog" aria-label="Open Liquid Tabs web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniGlass}><span>⌂<small>Home</small></span><span>◇<small>Explore</small></span><span>♡<small>Saved</small></span><span>○<small>You</small></span></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 04</span><strong>Liquid Tabs</strong><small>A floating tab bar · native iOS glass with fallbacks</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "swipe",
      description: "Swipe to reveal actions · full-swipe commit with undo",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "swipe")} aria-haspopup="dialog" aria-label="Open Swipe Row web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniSwipe}><span className={gallery.miniSwipeAction}>Delete</span><span className={gallery.miniSwipeRow}><b>Asha Rao</b><small>Lunch on Thursday?</small></span></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 05</span><strong>Swipe Row</strong><small>Swipe to reveal actions · full-swipe commit with undo</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "expand",
      description: "Tap to expand into a detail view · drag down to dismiss",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "expand")} aria-haspopup="dialog" aria-label="Open Expanding Card web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniExpand}><span className={gallery.miniExpandBack} /><span className={gallery.miniExpandCard}><small>THE DAILY LIST</small><b>Slow mornings</b></span></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 06</span><strong>Expanding Card</strong><small>Tap to expand into a detail view · drag down to dismiss</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "sort",
      description: "Lift, make a gap, scroll the edge · drop to settle",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "sort")} aria-haspopup="dialog" aria-label="Open Drag to Sort web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniSort}><span>01 · Sketch the idea <b>⠿</b></span><span>02 · Pick a direction <b>⠿</b></span><span>03 · Build the prototype <b>⠿</b></span></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 07</span><strong>Drag to Sort</strong><small>Lift, make a gap, scroll the edge · drop to settle</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "carousel",
      description: "Depth, tilt and a spring settle · swipe or focus a card",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "carousel")} aria-haspopup="dialog" aria-label="Open Stacked Carousel web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCarousel}><span>≋</span><span>↗<small>Take the long way</small></span><span>☾</span></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 08</span><strong>Stacked Carousel</strong><small>Depth, tilt and a spring settle · swipe or focus a card</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "gooey",
      description: "Actions pull out like liquid · tap the plus",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "gooey")} aria-haspopup="dialog" aria-label="Open Gooey Menu web preview">
        <div className={gallery.study} aria-hidden="true"><svg width="0" height="0" style={{ position: "absolute" }}><filter id="nativelet-mini-goo" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="6" /><feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 24 -11" /></filter></svg><div className={gallery.miniGooeyWrap}><div className={gallery.miniGooey}><i /><i /><i /><i /><b /></div><em className={gallery.miniGooeyPlus}>+</em></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 09</span><strong>Gooey Menu</strong><small>Actions pull out like liquid · tap the plus</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "ripple",
      description: "A theme switch that spreads from your tap",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "ripple")} aria-haspopup="dialog" aria-label="Open Theme Reveal web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniRipple}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 10</span><strong>Theme Reveal</strong><small>A theme switch that spreads from your tap</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "lens",
      description: "A lens that trails your finger",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "lens")} aria-haspopup="dialog" aria-label="Open Glass Lens web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniLens}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 11</span><strong>Glass Lens</strong><small>A lens that trails your finger</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "chart",
      description: "A smooth trend, a reading under your finger",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "chart")} aria-haspopup="dialog" aria-label="Open Scrub Chart web preview">
        <div className={gallery.study} aria-hidden="true"><svg width="240" height="150" viewBox="0 0 240 150"><rect width="240" height="150" rx="20" fill="#132d2b"/><path d="M 20 115 C 40 115 40 84 62 84 S 80 100 97 100 S 117 49 139 49 S 155 65 171 65 S 199 27 220 27 L 220 132 L 20 132 Z" fill="#57dfb622"/><path d="M 20 115 C 40 115 40 84 62 84 S 80 100 97 100 S 117 49 139 49 S 155 65 171 65 S 199 27 220 27" fill="none" stroke="#57dfb6" strokeWidth="3"/><line x1="139" x2="139" y1="22" y2="132" stroke="#accec3"/><circle cx="139" cy="49" r="5" fill="#57dfb6"/></svg></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 12</span><strong>Scrub Chart</strong><small>A smooth trend, a reading under your finger</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "pinch",
      description: "Pinch to change density · hold and drag to select",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "pinch")} aria-haspopup="dialog" aria-label="Open Pinch Gallery web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniPinch}><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 13</span><strong>Pinch Gallery</strong><small>Pinch to change density · hold and drag to select</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "curl",
      description: "A curved fold, a paper back, a turn that follows your finger",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "curl")} aria-haspopup="dialog" aria-label="Open Page Curl web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCurl}><span>FIELD NOTES</span><strong>Into the green.</strong><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 14</span><strong>Page Curl</strong><small>A curved fold, a paper back, a turn that follows your finger</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "orbit",
      description: "A sphere of tiles that lands as a scannable code",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "orbit")} aria-haspopup="dialog" aria-label="Open Orbit QR web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniOrbit}>{Array.from({ length: 36 }, (_, i) => <i key={i} />)}</div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 15</span><strong>Orbit QR</strong><small>A sphere of tiles that lands as a scannable code</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "blossom",
      description: "A voxel blossom tree that flattens into a scannable code",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "blossom")} aria-haspopup="dialog" aria-label="Open Blossom QR web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniBlossom}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 16</span><strong>Blossom QR</strong><small>A voxel blossom tree that flattens into a scannable code</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "light",
      description: "A bulb on a cord relights the scene as you drag it",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "light")} aria-haspopup="dialog" aria-label="Open Light on Painting web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniLight}><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 17</span><strong>Light on Painting</strong><small>A bulb on a cord relights the scene as you drag it</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "morph",
      description: "A paragraph whose letters fly into a picture and back",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "morph")} aria-haspopup="dialog" aria-label="Open Text Morph web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniMorph}>{"lighthouse keeper wiped the glass".split("").map((c, i) => <i key={i}>{c}</i>)}</div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 18</span><strong>Text Morph</strong><small>A paragraph whose letters fly into a picture and back</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "genie",
      description: "A textured card funnels into a target · drag to reverse",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "genie")} aria-haspopup="dialog" aria-label="Open Genie Dismiss web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniGenie}><span>FIELD NOTES</span><strong>A little room<br />to wander.</strong><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 19</span><strong>Genie Dismiss</strong><small>A textured card funnels into a target · drag to reverse</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "transitions",
      description: "Drag scrubs a shader transition · flick to fly",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "transitions")} aria-haspopup="dialog" aria-label="Open GL Transitions web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniTransitions}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 21</span><strong>GL Transitions</strong><small>Drag scrubs a shader transition · flick to fly</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "fold",
      description: "A paper pass that unfolds under your finger · drag to fold",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "fold")} aria-haspopup="dialog" aria-label="Open Folded Pass web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniFold}><span>BLR → LHR</span><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 20</span><strong>Folded Pass</strong><small>A paper pass that unfolds under your finger · drag to fold</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "flap",
      description: "Letter flaps clatter to the next word · tap to flip",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "flap")} aria-haspopup="dialog" aria-label="Open Split-Flap Board web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniFlap}><i /><i /><i /><i /><i /><i /><i /><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 24</span><strong>Split-Flap Board</strong><small>Letter flaps clatter to the next word · tap to flip</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "mosaic",
      description: "Paintings as 2,816 flying tiles · tap to ripple to the next",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "mosaic")} aria-haspopup="dialog" aria-label="Open Mosaic Gallery web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniMosaic}><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 23</span><strong>Mosaic Gallery</strong><small>Paintings as 2,816 flying tiles · tap to ripple to the next</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "bubbles",
      description: "Fling, bounce and pop-select topics · a real physics solver",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "bubbles")} aria-haspopup="dialog" aria-label="Open Bubble Picker web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniBubbles}><i style={{ left: 24, top: 62, width: 54, height: 54, background: "#e2725b" }} /><i style={{ left: 88, top: 18, width: 44, height: 44, background: "#5ca4a9" }} /><i style={{ left: 96, top: 84, width: 40, height: 40, background: "#f2a65a" }} /><i style={{ left: 152, top: 44, width: 58, height: 58, background: "#8e7cc3" }} /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 22</span><strong>Bubble Picker</strong><small>Fling, bounce and pop-select topics · a real physics solver</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "fog",
      description: "Wipe the misted window · beads run, fog creeps back",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "fog")} aria-haspopup="dialog" aria-label="Open Fogged Glass web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniFog}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 26</span><strong>Fogged Glass</strong><small>Wipe the misted window · beads run, fog creeps back</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "banner",
      description: "A banner in the breeze · drag the fabric and let go",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "banner")} aria-haspopup="dialog" aria-label="Open Cloth Banner web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCloth}><i /><b>FLOWER SHOW</b></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 25</span><strong>Cloth Banner</strong><small>A banner in the breeze · drag the fabric and let go</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "crumple",
      description: "Crumple a sheet into a ball · flick it, roll it, smooth it out",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "crumple")} aria-haspopup="dialog" aria-label="Open Paper Crumple web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCrumple}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 40</span><strong>Paper Crumple</strong><small>Crumple a sheet into a ball · flick it, roll it, smooth it out</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "cradle",
      description: "Pull back and release · momentum clicks through, same count swings out",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "cradle")} aria-haspopup="dialog" aria-label="Open Newton's Cradle web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCradle}><i /><i /><i /><i /><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 47</span><strong>Newton&apos;s Cradle</strong><small>Pull back and release · momentum clicks through, same count swings out</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "jenga",
      description: "Pull blocks from a 3D tower with real physics · it wobbles, drags along and topples",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "jenga")} aria-haspopup="dialog" aria-label="Open Jenga Tower web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/jenga-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 61</span><strong>Jenga Tower</strong><small>Pull blocks from a 3D tower with real physics · it wobbles, drags along and topples</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "cube",
      description: "Turn any layer of a 3D cube like a real one · it coasts, clicks into place and scrambles, undoes and solves",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "cube")} aria-haspopup="dialog" aria-label="Open Rubik's Cube web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/cube-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 60</span><strong>Rubik&apos;s Cube</strong><small>Turn any layer of a 3D cube like a real one · it coasts, clicks into place and scrambles, undoes and solves</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "tear",
      description: "Pull the stub of a perforated ticket · the paper tears bridge by bridge and the stub falls free",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "tear")} aria-haspopup="dialog" aria-label="Open Tear-off Ticket web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/tear-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 59</span><strong>Tear-off Ticket</strong><small>Pull the stub of a perforated ticket · the paper tears bridge by bridge and the stub falls free</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "roulette",
      description: "Spin a 3D roulette wheel · the ball circles, drops, bounces and settles",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "roulette")} aria-haspopup="dialog" aria-label="Open Roulette Wheel web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/roulette-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 58</span><strong>Roulette Wheel</strong><small>Spin a 3D roulette wheel · the ball circles, drops, bounces and settles</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "origami",
      description: "Fold a sheet of paper any way you like · press and drag in any direction",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "origami")} aria-haspopup="dialog" aria-label="Open Origami Fold web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/origami-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 57</span><strong>Origami Fold</strong><small>Fold a sheet of paper any way you like · press and drag in any direction</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "dice",
      description: "Pick up, flick and throw real 3D dice · they tumble, bounce and settle",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "dice")} aria-haspopup="dialog" aria-label="Open 3D Dice Tray web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/dice-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 55</span><strong>3D Dice Tray</strong><small>Pick up, flick and throw real 3D dice · they tumble, bounce and settle</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "burn",
      description: "Touch to ignite · hold to feed the fire, restore to rewind it",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "burn")} aria-haspopup="dialog" aria-label="Open Burn Dismiss web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/burn-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 54</span><strong>Burn Dismiss</strong><small>Touch to ignite · hold to feed the fire, restore to rewind it</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "patchbay",
      description: "Unplug, swing and reconnect a weighted cable",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "patchbay")} aria-haspopup="dialog" aria-label="Open Cable Patchbay web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/patchbay-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 53</span><strong>Cable Patchbay</strong><small>Unplug, swing and reconnect a weighted cable</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "slingshot",
      description: "Pull the pouch back, aim by the dots · release to launch",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "slingshot")} aria-haspopup="dialog" aria-label="Open Slingshot web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/slingshot-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 52</span><strong>Slingshot</strong><small>Pull the pouch back, aim by the dots · release to launch</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "liquidrefresh",
      description: "Pull the list down · a drop of water stretches, snaps and refreshes",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "liquidrefresh")} aria-haspopup="dialog" aria-label="Open Liquid Pull-to-Refresh web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/liquid-refresh-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 62</span><strong>Liquid Pull-to-Refresh</strong><small>Pull the list down · a drop of water stretches, snaps and refreshes</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "winerack",
      description: "Three bottles in a cellar rack · pull one and it rolls out label first",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "winerack")} aria-haspopup="dialog" aria-label="Open Wine Rack web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/wine-rack-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 82</span><strong>Wine Rack</strong><small>Pull a bottle · it rolls out of its cradle, label first</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "orrery",
      description: "A brass orrery · turn the crank, real planetary periods",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "orrery")} aria-haspopup="dialog" aria-label="Open Orrery web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/orrery-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 83</span><strong>Orrery</strong><small>Turn the crank · Mercury laps the Earth four times a year</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "waitlistenvelope",
      description: "A waitlist field with an envelope in a slot behind it · the address goes in, a letter comes out",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "waitlistenvelope")} aria-haspopup="dialog" aria-label="Open Waitlist Envelope web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/waitlist-envelope-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 84</span><strong>Waitlist Envelope</strong><small>Type an address · the envelope takes it and a letter comes out</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "scratchcard",
      description: "Rub the foil off a gift card · the code comes out and copies",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "scratchcard")} aria-haspopup="dialog" aria-label="Open Scratch Card web preview">
        <div className={gallery.study} aria-hidden="true">
          <div style={{width:156,height:98,borderRadius:10,background:"linear-gradient(180deg,#f6f8fa,#cfd5dc)",boxShadow:"0 8px 18px rgba(38,34,26,0.20)",position:"relative",overflow:"hidden"}}>
            <div style={{position:"absolute",left:12,top:11,fontSize:8,letterSpacing:2,fontWeight:700,color:"#2c3138"}}>NATIVE</div>
            <div style={{position:"absolute",right:12,top:9,fontSize:11,fontWeight:700,color:"#2c3138"}}>$25</div>
            <div style={{position:"absolute",left:10,right:10,top:32,height:30,borderRadius:5,background:"linear-gradient(90deg,#eef1f4,#cfd4da)",boxShadow:"inset 0 0 0 1px #b9bfc7",overflow:"hidden"}}>
              <div style={{position:"absolute",inset:0,background:"repeating-linear-gradient(112deg,rgba(255,255,255,0.95) 0 2px,rgba(158,164,172,0.30) 2px 3px)"}} />
            </div>
            <div style={{position:"absolute",left:12,top:76,fontSize:9,letterSpacing:1.8,fontWeight:700,color:"#3a4149"}}>8F3K 9TQ2</div>
          </div>
        </div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 85</span><strong>Scratch Card</strong><small>Rub the foil off · the code comes out and copies</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "aperture",
      description: "Nine blades · drag the ring from f/1.4 to f/22 and hear each detent",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "aperture")} aria-haspopup="dialog" aria-label="Open Camera Aperture web preview">
        <div className={gallery.study} aria-hidden="true">
          <svg width="140" height="140" viewBox="0 0 200 200" role="presentation">
            <circle cx="100" cy="100" r="98" fill="#14161a" />
            <circle cx="100" cy="100" r="86" fill="#22252a" />
            {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((deg) => (
              <path key={deg} d="M100 100 L186 100 A86 86 0 0 1 158 160 Z" fill="#31353b" stroke="#0d0e10" strokeWidth="1" transform={`rotate(${deg} 100 100)`} />
            ))}
            <circle cx="100" cy="100" r="27" fill="#fff8e6" />
            <circle cx="100" cy="100" r="27" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1" />
          </svg>
        </div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 91</span><strong>Camera Aperture</strong><small>Nine blades · drag the ring from f/1.4 to f/22</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "bookshelf",
      description: "Nine real jackets · hover one, pull it out and it turns to show its cover",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "bookshelf")} aria-haspopup="dialog" aria-label="Open Bookshelf web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/bookshelf-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 74</span><strong>Bookshelf</strong><small>Nine real jackets · hover one, pull it out and it turns to show its cover</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "cardwallet",
      description: "Five cards · tap the wallet, pull one out and it turns over",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "cardwallet")} aria-haspopup="dialog" aria-label="Open Card Wallet web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/card-wallet-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 75</span><strong>Card Wallet</strong><small>Five cards · tap the wallet, pull one out and it turns over</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "tapemeasure",
      description: "Pull the blade any way · it bends where you pull, then snaps home",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "tapemeasure")} aria-haspopup="dialog" aria-label="Open Tape Measure web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/tape-measure-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 76</span><strong>Tape Measure</strong><small>Pull the blade any way · it bends where you pull, then snaps home</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "stirling",
      description: "Turn the flywheel · a real hot-air engine that catches or dies",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "stirling")} aria-haspopup="dialog" aria-label="Open Stirling Engine web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniStirling}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 77</span><strong>Stirling Engine</strong><small>Turn the flywheel · a real hot-air engine that catches or dies</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "mirror",
      description: "A printed smear that reads as a picture in a mirrored cylinder",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "mirror")} aria-haspopup="dialog" aria-label="Open Anamorphic Mirror web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/anamorphic-mirror-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 72</span><strong>Anamorphic Mirror</strong><small>Two platforms, three struts, nine cords · nothing touches and it floats</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "tensegrity",
      description: "Two platforms, three struts, nine cords · nothing touches and it floats",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "tensegrity")} aria-haspopup="dialog" aria-label="Open Tensegrity Table web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/tensegrity-table-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 72</span><strong>Tensegrity Table</strong><small>Two platforms, three struts, nine cords · nothing touches and it floats</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "mach",
      description: "Break the sound barrier · the shock cone emerges from the wavefronts",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "mach")} aria-haspopup="dialog" aria-label="Open Mach Cone web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/mach-cone-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 71</span><strong>Mach Cone</strong><small>Break the sound barrier · the shock cone emerges from the wavefronts</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "forcechains",
      description: "Squeeze the pile · rainbow fringes trace the load paths",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "forcechains")} aria-haspopup="dialog" aria-label="Open Force Chains web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/force-chains-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 69</span><strong>Force Chains</strong><small>Squeeze the pile · rainbow fringes trace the load paths</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "storm",
      description: "Drag the wand · fractal lightning forks to the ground rods",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "storm")} aria-haspopup="dialog" aria-label="Open Storm Rod web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/storm-rod-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 68</span><strong>Storm Rod</strong><small>Drag the wand · fractal lightning forks to the ground rods</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "upload",
      description: "Drop, upload, done · one pill morphs through the whole flow",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "upload")} aria-haspopup="dialog" aria-label="Open Upload Morph web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/upload-morph-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 67</span><strong>Upload Morph</strong><small>Drop, upload, done · one pill morphs through the whole flow</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "schrodinger",
      description: "Fire a quantum wavepacket at slits and walls · interference and tunnelling",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "schrodinger")} aria-haspopup="dialog" aria-label="Open Schrodinger Tank web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/schrodinger-tank-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 66</span><strong>Schrodinger Tank</strong><small>Fire a quantum wavepacket at slits and walls · interference and tunnelling</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "lavalamp",
      description: "Wax rises, cools and sinks · blobs merge and pinch apart",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "lavalamp")} aria-haspopup="dialog" aria-label="Open Lava Lamp web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/lava-lamp-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 64</span><strong>Lava Lamp</strong><small>Wax rises, cools and sinks · blobs merge and pinch apart</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "soapbubble",
      description: "Blow it, steer it, poke it · thin-film swirls and merging",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "soapbubble")} aria-haspopup="dialog" aria-label="Open Soap Bubble web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/soap-bubble-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 63</span><strong>Soap Bubble</strong><small>Blow it, steer it, poke it · thin-film swirls and merging</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "pottery",
      description: "Drag across spinning clay · press it in, pull it out, shape a vase",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "pottery")} aria-haspopup="dialog" aria-label="Open Pottery Wheel web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/pottery-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 51</span><strong>Pottery Wheel</strong><small>Drag across spinning clay · press it in, pull it out, shape a vase</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "zipper",
      description: "Pull to unzip, reveal and close · fabric with a little give",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "zipper")} aria-haspopup="dialog" aria-label="Open Zipper Reveal web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/zipper-cover.svg" alt="" style={{height:"140px",width:"auto",maxWidth:"74%",borderRadius:"10px",boxShadow:"0 6px 14px #17252422"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 50</span><strong>Zipper Reveal</strong><small>Pull to unzip, reveal and close · fabric with a little give</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "gyro",
      description: "Flick the rotor, torque the gimbals · angular momentum in three dimensions",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "gyro")} aria-haspopup="dialog" aria-label="Open Gyroscope web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/gyroscope-cover.svg" alt="" style={{height:"92px",width:"auto",maxWidth:"52%",objectFit:"contain",borderRadius:"14px",boxShadow:"0 6px 14px rgba(4,8,16,0.35)"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 49</span><strong>Gyroscope</strong><small>Flick the rotor, torque the gimbals · angular momentum in three dimensions</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "galton",
      description: "Tap or pour wooden beads · the bell curve emerges from real collisions",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "galton")} aria-haspopup="dialog" aria-label="Open Galton Board web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniGalton}><i /><i /><i /><i /><i /><i /><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 48</span><strong>Galton Board</strong><small>Tap or pour wooden beads · the bell curve emerges from real collisions</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "pins",
      description: "Sculpt lasting impressions in a thousand metal pins",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "pins")} aria-haspopup="dialog" aria-label="Open Pin Art Board web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniPins}><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 46</span><strong>Pin Art Board</strong><small>Sculpt lasting impressions in a thousand metal pins</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "plasma",
      description: "Branching electric filaments · touch to gather, release to scatter",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "plasma")} aria-haspopup="dialog" aria-label="Open Plasma Globe web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniPlasma}><i /><i /><i /><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 45</span><strong>Plasma Globe</strong><small>Branching electric filaments · touch to gather, release to scatter</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "cymatics",
      description: "Sand on a vibrating plate · drag to retune, tap to scatter",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "cymatics")} aria-haspopup="dialog" aria-label="Open Cymatics web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCymatics}><i /><i /><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 44</span><strong>Cymatics</strong><small>Sand on a vibrating plate · drag to retune, tap to scatter</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "venom",
      description: "Tendrils reach out, grab your finger and snap back",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "venom")} aria-haspopup="dialog" aria-label="Open Venom Button web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniVenom}><i /><i /><i /><i /><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 43</span><strong>Venom Button</strong><small>Tendrils reach out, grab your finger and snap back</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "recorder",
      description: "Hold to record · slide to cancel, drag up to lock",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "recorder")} aria-haspopup="dialog" aria-label="Open Voice Recorder web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniRecorder}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 42</span><strong>Voice Recorder</strong><small>Hold to record · slide to cancel, drag up to lock</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "shatter",
      description: "Break a pane of glass · 360 shards fall, spin and collide",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "shatter")} aria-haspopup="dialog" aria-label="Open Glass Shatter web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniShatter}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 41</span><strong>Glass Shatter</strong><small>Break a pane of glass · 360 shards fall, spin and collide</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "flow",
      description: "1,400 particles ride a live fluid current · drag to stir, watch it heal",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "flow")} aria-haspopup="dialog" aria-label="Open Flow Field web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniFlow}><i /><i /><i /><i /><i /><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 39</span><strong>Flow Field</strong><small>1,400 particles ride a live fluid current · drag to stir, watch it heal</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "player",
      description: "Drag the bar into a full player · artwork morphs, waveform scrubs",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "player")} aria-haspopup="dialog" aria-label="Open Mini Player web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniPlayer}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 38</span><strong>Mini Player</strong><small>Drag the bar into a full player · artwork morphs, waveform scrubs</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "path",
      description: "Your signature · drawn by you, replayed in ink",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "path")} aria-haspopup="dialog" aria-label="Open Signature Ink web preview">
        <div className={gallery.study} aria-hidden="true"><svg viewBox="0 0 340 220" width="78%" height="78%"><path d="M38 150 C75 130 100 58 115 65 C135 75 58 173 80 172 C100 176 145 115 151 122 C165 143 116 166 139 166 C155 165 170 146 173 143 C177 160 195 172 213 145 C218 134 217 123 220 119 M76 188 C150 168 242 177 293 145" fill="none" stroke="#294b38" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 37</span><strong>Signature Ink</strong><small>Your signature · drawn by you, replayed in ink</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "timeline",
      description: "Pinch to zoom · trim, scrub and snap in source time",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "timeline")} aria-haspopup="dialog" aria-label="Open Timeline Trim web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniTimeline}><i/><b/><em/></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 36</span><strong>Timeline Trim</strong><small>Pinch to zoom · trim, scrub and snap in source time</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "wheel",
      description: "Spin three glass drums · real inertia, ticks sharpen as they slow",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "wheel")} aria-haspopup="dialog" aria-label="Open Wheel Time Picker web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniWheel}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 35</span><strong>Wheel Time Picker</strong><small>Spin three glass drums · real inertia, ticks sharpen as they slow</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "range",
      description: "Pick two dates · a photo stack reloads and fans out",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "range")} aria-haspopup="dialog" aria-label="Open Range Stack web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniRange}><i /><b /><em /><span /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 34</span><strong>Range Stack</strong><small>Pick two dates · a photo stack reloads and fans out</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "strings",
      description: "Drag and release copper strings · waves reflect and fade",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "strings")} aria-haspopup="dialog" aria-label="Open Plucked Strings web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniStrings}><i /><b /><em /><span /><strong /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 33</span><strong>Plucked Strings</strong><small>Drag and release copper strings · waves reflect and fade</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "hourglass",
      description: "Tilt and flip a glass hourglass · real granular physics",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "hourglass")} aria-haspopup="dialog" aria-label="Open Sand Hourglass web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniHourglass}><i /><b /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 32</span><strong>Sand Hourglass</strong><small>Tilt and flip a glass hourglass · real granular physics</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "prism",
      description: "Drag a glass prism through a light beam · real refraction splits a rainbow",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "prism")} aria-haspopup="dialog" aria-label="Open Prism web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniPrism}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 31</span><strong>Prism</strong><small>Drag a glass prism through a light beam · real refraction splits a rainbow</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "reveal",
      description: "Drag across a picture · it turns into glyphs under your finger",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "reveal")} aria-haspopup="dialog" aria-label="Open Code Reveal web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniReveal}><i /><b>@#x+=:.</b></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 30</span><strong>Code Reveal</strong><small>Drag across a picture · it turns into glyphs under your finger</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "coin",
      description: "Flick a floating metal coin · it tumbles with exact rigid-body physics",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "coin")} aria-haspopup="dialog" aria-label="Open Coin web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCoin}><i /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 29</span><strong>Coin</strong><small>Flick a floating metal coin · it tumbles with exact rigid-body physics</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "blackhole",
      description: "Drag a black hole across a starfield · real gravitational lensing",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "blackhole")} aria-haspopup="dialog" aria-label="Open Black Hole Lens web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniBlackHole}><i /><b /><u /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 28</span><strong>Black Hole Lens</strong><small>Drag a black hole across a starfield · real gravitational lensing</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "pendulum",
      description: "Grab and fling a double pendulum · glowing trails, exact physics",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "pendulum")} aria-haspopup="dialog" aria-label="Open Chaos Pendulum web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniPendulum}><i /><b /><u /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 27</span><strong>Chaos Pendulum</strong><small>Grab and fling a double pendulum · glowing trails, exact physics</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "caliper",
      description: "A vernier caliper · open the jaws, read the scale to 0.02 mm",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "caliper")} aria-haspopup="dialog" aria-label="Open Vernier Caliper web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/caliper-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 81</span><strong>Vernier Caliper</strong><small>A vernier caliper · open the jaws, read the scale to 0.02 mm</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "galileo",
      description: "A Galileo thermometer · set the room, bulbs cross one at a time",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "galileo")} aria-haspopup="dialog" aria-label="Open Galileo Thermometer web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/galileo-cover.svg" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 86</span><strong>Galileo Thermometer</strong><small>A Galileo thermometer · set the room, bulbs cross one at a time</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "addtobasket",
      description: "A shop list \u00b7 press Add and the item is thrown into the basket",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "addtobasket")} aria-haspopup="dialog" aria-label="Open Add to Basket web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/add-to-basket-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW \u00b7 87</span><strong>Add to Basket</strong><small>A shop list \u00b7 press Add and the item is thrown into the basket</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "slideconfirm",
      description: "A payment confirm · the magnet takes the knob and clicks it in",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "slideconfirm")} aria-haspopup="dialog" aria-label="Open Slide to Confirm web preview">
        <div className={gallery.study} aria-hidden="true"><img src="/slide-to-confirm-cover.png" alt="" style={{height:"150px",width:"auto",maxWidth:"94%",objectFit:"contain"}} /></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 89</span><strong>Slide to Confirm</strong><small>A payment confirm · the magnet takes the knob and clicks it in</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "compass",
      description: "A liquid compass · turn the bezel, heel it, watch the card settle",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "compass")} aria-haspopup="dialog" aria-label="Open Liquid Compass web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniCompass}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 80</span><strong>Liquid Compass</strong><small>A liquid compass · turn the bezel, heel it, watch the card settle</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "drawer",
      description: "A cabinet drawer · a turned knob, a brass latch and a lever on its runner",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "drawer")} aria-haspopup="dialog" aria-label="Open Wooden Drawer web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniDrawer}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 79</span><strong>Wooden Drawer</strong><small>A cabinet drawer · a turned knob, a brass latch and a lever on its runner</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "seismo",
      description: "Shake the plinth · a real seismometer that rings at its own frequency",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "seismo")} aria-haspopup="dialog" aria-label="Open Seismograph web preview">
        <div className={gallery.study} aria-hidden="true"><div className={gallery.miniSeismo}><i /><b /><em /></div></div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 78</span><strong>Seismograph</strong><small>Shake the plinth · a real seismometer that rings at its own frequency</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
    {
      id: "fittingroom",
      description: "A dress form and a rail · drag a garment on and it drapes",
      node: (
      <button className={gallery.tile} onClick={(event) => openComponent(event, "fittingroom")} aria-haspopup="dialog" aria-label="Open Fitting Room web preview">
        <div className={gallery.study} aria-hidden="true">
          <svg viewBox="0 0 168 128" width="88%" height="150" role="presentation">
            <line x1="10" y1="30" x2="78" y2="30" stroke="#b08d57" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M18 30 v38 q0 11 11 11 h9 q11 0 11 -11 v-38 z" fill="#b2755e" opacity="0.5" />
            <path d="M44 30 v46 q0 11 11 11 h9 q11 0 11 -11 v-46 z" fill="#3d4250" opacity="0.45" />
            <path d="M108 38 q10 -6 19 0 q9 6 7 15 q-2 8 -12 8 q-11 0 -13 -8 q-2 -9 -1 -15 z" fill="#e9e2d6" stroke="#cfc6b6" strokeWidth="1.4" />
            <path d="M104 60 q-3 18 2 30 q6 10 14 10 q9 0 15 -10 q5 -12 2 -30 z" fill="#8d9c86" opacity="0.55" stroke="#6f7d69" strokeWidth="1.2" />
            <line x1="120" y1="100" x2="120" y2="118" stroke="#6b4a33" strokeWidth="3" strokeLinecap="round" />
            <line x1="106" y1="119" x2="134" y2="119" stroke="#6b4a33" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className={gallery.caption}><div><span className={gallery.label}>WEB PREVIEW · 90</span><strong>Fitting Room</strong><small>A dress form and a rail · drag a garment on and it drapes</small></div><ArrowUpRight size={20} aria-hidden="true" /></div>
      </button>
      ),
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const activeField = field === 0 ? null : FIELD_ORDER[field - 1];
  const fieldOptions = ["All fields", ...FIELD_ORDER.map((name) => FIELD_LABELS[name])];
  const matches = (tile: Tile) => {
    const meta = META[tile.id];
    if (activeField && meta.field !== activeField) return false;
    if (!normalizedQuery) return true;
    const haystack = `${meta.title} ${tile.description} ${FIELD_LABELS[meta.field]}`.toLowerCase();
    return normalizedQuery.split(/\s+/).every((word) => haystack.includes(word));
  };
  const rankTile = (id: ComponentId) => {
    const featured = FEATURED.indexOf(id);
    return featured === -1
      ? FEATURED.length + tiles.findIndex((tile) => tile.id === id)
      : featured;
  };
  const orderedTiles = [...tiles].sort((a, b) => rankTile(a.id) - rankTile(b.id));
  const filteredTiles = orderedTiles.filter(matches);
  const shownTiles = filteredTiles.slice(0, shown);

  return (
    <MotionConfig reducedMotion="user">
      <div className={styles.site}>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <header className={styles.header}>
          <a href="#" className={styles.wordmark} aria-label="Nativelet home">
            <span className={styles.mark}>n.</span> nativelet
          </a>
          <nav aria-label="Main navigation">
            <a href="#components">Components</a>
            <a href="/sponsor" className={styles.sponsorLink}>
              Sponsor
            </a>
            <a
              href={REPO}
              className={styles.github}
              aria-label={
                stars === null
                  ? "Nativelet on GitHub"
                  : `Nativelet on GitHub, ${stars} ${stars === 1 ? "star" : "stars"}`
              }
            >
              <Github size={17} />
              <span>GitHub</span>
              {stars !== null && <StarCount count={stars} />}
              <ArrowUpRight size={14} />
            </a>
          </nav>
        </header>
        <main id="main">
          <section className={styles.hero} aria-labelledby="hero-title">
            <motion.div
              className={styles.heroCopy}
              initial={false}
              animate={{ opacity: 1, y: 0 }}
            >
              <p className={styles.eyebrow}>
                <span className={styles.dot} /> OPEN-SOURCE REACT NATIVE
                INTERACTION COMPONENTS
              </p>
              <h1 id="hero-title">
                Small interactions.
                <br />
                <span>A little more</span>
                <br />
                <em>feeling.</em>
                <span className={styles.asterisk} aria-hidden="true">
                  ✳
                </span>
              </h1>
              <p className={styles.intro}>
                Exploring the details that make an interface feel alive. React
                Native components with source code you can copy and use.
              </p>
              <div className={styles.actions}>
                <a href="#components" className={styles.primary}>
                  Explore the components
                </a>
              </div>
            </motion.div>
            <div className={styles.heroVisual}>
              <HeroShowcase paused={paused} />
              <div className={styles.visualCaption}>
                <span>
                  <span className={styles.dot} /> Looping web previews, not the native
                  Skia render
                </span>
                <button
                  onClick={() => setPaused(!paused)}
                  aria-pressed={paused}
                  aria-label={
                    paused
                      ? "Resume decorative motion"
                      : "Pause decorative motion"
                  }
                >
                  {paused ? <Play size={14} /> : <Pause size={14} />}
                </button>
              </div>
            </div>
          </section>
          <div className={styles.strip}>
            <span>
              <Layers size={17} /> Start with the interaction
            </span>
            <span>
              <Code2 size={17} /> Explore the source
            </span>
          </div>
          <section
            id="components"
            className={styles.components}
            aria-labelledby="component-title"
          >
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.eyebrow}>THE COMPONENTS</p>
                <h2 id="component-title">
                  A small start.
                  <br />
                  Plenty to play with.
                </h2>
              </div>
              <p>
                React Native components with interactive web previews.
                <br />
                Open one to try it and copy its React Native source.
              </p>
            </div>
            <div className={gallery.searchRow}>
              <label htmlFor="component-search" className={gallery.searchLabel}>Search components</label>
              <input
                id="component-search"
                type="search"
                className={gallery.search}
                placeholder="Search components, e.g. swipe, tabs, toast"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setShown(PAGE_SIZE);
                }}
                autoComplete="off"
              />
              <span id="component-field-label" className={gallery.searchLabel}>Filter by field</span>
              <SourceDropdown
                id="component-field"
                labelId="component-field-label"
                variant="toolbar"
                options={fieldOptions}
                value={field}
                onChange={(index) => {
                  setField(index);
                  setShown(PAGE_SIZE);
                }}
              />
              <p className={gallery.searchCount} role="status" aria-live="polite">
                {filteredTiles.length < COMPONENT_COUNT
                  ? `${filteredTiles.length} of ${COMPONENT_COUNT} components`
                  : shownTiles.length < COMPONENT_COUNT
                    ? `${shownTiles.length} of ${COMPONENT_COUNT} components`
                    : `${COMPONENT_COUNT} components`}
              </p>
            </div>
            {filteredTiles.length === 0 ? (
              <div className={gallery.empty}>
                <p>No components match &ldquo;{query.trim()}&rdquo;.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setField(0);
                    setShown(PAGE_SIZE);
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : null}
            <div className={gallery.grid}>
              {shownTiles.map((tile) => (
                <Fragment key={tile.id}>{tile.node}</Fragment>
              ))}
            </div>
            {shownTiles.length < filteredTiles.length ? (
              <div className={gallery.more}>
                <button
                  type="button"
                  className={gallery.loadMore}
                  onClick={() => setShown((count) => count + PAGE_SIZE)}
                >
                  Load more
                </button>
              </div>
            ) : null}
            <dialog ref={dialog} className={gallery.dialog} aria-labelledby="preview-dialog-title" aria-describedby="preview-dialog-description" onClose={afterClose} onCancel={(event) => { event.preventDefault(); closeComponent(); }} onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const elements = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], select, [tabindex="0"]')).filter((element) => element.getClientRects().length > 0);
              const first = elements[0];
              const last = elements[elements.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }} onClick={(event) => {
              if (event.target !== event.currentTarget) return;
              const box = event.currentTarget.getBoundingClientRect();
              if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeComponent();
            }}>
              <span id="preview-dialog-description" className={gallery.srOnly}>Web preview of the React Native {meta.title}. Press Escape or tap outside the dialog to close it.</span>
              <div className={gallery.dialogBody}>
            <div className={styles.workbench}>
              <div className={styles.workbenchHead}>
                <div>
                  <h3 id="preview-dialog-title">
                    {meta.title} <span>{meta.number}</span>
                  </h3>
                </div>
                <div
                  className={styles.viewTabs}
                  role="group"
                  aria-label={`${meta.title} view`}
                >
                  <button
                    aria-pressed={panel === "preview"}
                    onClick={() => setPanel("preview")}
                  >
                    {panel === "preview" && (
                      <motion.span layoutId="view-pill" className={styles.viewPill} transition={slide} />
                    )}
                    <span className={styles.toggleLabel}>Preview</span>
                  </button>
                  <button
                    aria-pressed={panel === "code"}
                    onClick={() => setPanel("code")}
                  >
                    {panel === "code" && (
                      <motion.span layoutId="view-pill" className={styles.viewPill} transition={slide} />
                    )}
                    <span className={styles.toggleLabel}><Code2 size={14} /> Code</span>
                  </button>
                </div>
              </div>
              {panel === "preview" ? (
                <>
                {which === "fittingroom" ? (dialogOpen ? <FittingRoomPreview /> : null) : which === "slideconfirm" ? (dialogOpen ? <SlideToConfirmPreview /> : null) : which === "addtobasket" ? (dialogOpen ? <AddToBasketPreview /> : null) : which === "galileo" ? (dialogOpen ? <GalileoThermometerPreview /> : null) : which === "scratchcard" ? (dialogOpen ? <ScratchCardPreview /> : null) : which === "aperture" ? (dialogOpen ? <CameraAperturePreview /> : null) : which === "waitlistenvelope" ? (dialogOpen ? <WaitlistEnvelopePreview /> : null) : which === "orrery" ? (dialogOpen ? <OrreryPreview /> : null) : which === "winerack" ? (dialogOpen ? <WineRackPreview /> : null) : which === "caliper" ? (dialogOpen ? <CaliperPreview /> : null) : which === "compass" ? (dialogOpen ? <CompassPreview /> : null) : which === "drawer" ? (dialogOpen ? <WoodenDrawerPreview /> : null) : which === "seismo" ? (dialogOpen ? <SeismographPreview /> : null) : which === "stirling" ? (dialogOpen ? <StirlingEnginePreview /> : null) : which === "tapemeasure" ? (dialogOpen ? <TapeMeasurePreview /> : null) : which === "cardwallet" ? (dialogOpen ? <CardWalletPreview /> : null) : which === "bookshelf" ? (dialogOpen ? <BookshelfPreview /> : null) : which === "mirror" ? (dialogOpen ? <AnamorphicMirrorPreview /> : null) : which === "tensegrity" ? (dialogOpen ? <TensegrityTablePreview /> : null) : which === "mach" ? (dialogOpen ? <MachConePreview /> : null)  : which === "forcechains" ? (dialogOpen ? <ForceChainsPreview /> : null) : which === "storm" ? (dialogOpen ? <StormRodPreview /> : null) : which === "upload" ? (dialogOpen ? <UploadMorphPreview /> : null) : which === "schrodinger" ? (dialogOpen ? <SchrodingerTankPreview /> : null) : which === "lavalamp" ? (dialogOpen ? <LavaLampPreview /> : null) : which === "soapbubble" ? (dialogOpen ? <SoapBubblePreview /> : null) : which === "liquidrefresh" ? (dialogOpen ? <LiquidRefreshPreview /> : null) : which === "jenga" ? (dialogOpen ? <JengaTowerPreview /> : null) : which === "cube" ? (dialogOpen ? <RubiksCubePreview /> : null) : which === "tear" ? (dialogOpen ? <TearTicketPreview /> : null) : which === "roulette" ? (dialogOpen ? <RouletteWheelPreview /> : null) : which === "origami" ? (dialogOpen ? <OrigamiFoldPreview /> : null) : which === "dice" ? (dialogOpen ? <DiceTrayPreview /> : null) : which === "burn" ? (dialogOpen ? <BurnDismissPreview /> : null) : which === "patchbay" ? (dialogOpen ? <CablePatchbayPreview /> : null) : which === "slingshot" ? (dialogOpen ? <SlingshotPreview /> : null) : which === "pottery" ? (dialogOpen ? <PotteryWheelPreview /> : null) : which === "zipper" ? (dialogOpen ? <ZipperRevealPreview /> : null) : which === "gyro" ? <GyroscopePreview /> : which === "galton" ? <GaltonBoardPreview /> : which === "cradle" ? <NewtonsCradlePreview /> : which === "pins" ? <PinArtBoardPreview /> : which === "plasma" ? <PlasmaGlobePreview /> : which === "cymatics" ? <CymaticsPreview /> : which === "venom" ? <VenomButtonPreview /> : which === "recorder" ? <VoiceRecorderPreview /> : which === "shatter" ? <GlassShatterPreview /> : which === "crumple" ? <PaperCrumplePreview /> : which === "flow" ? <FlowFieldPreview /> : which === "player" ? <MiniPlayerPreview /> : which === "path" ? <MotionPathPreview /> : which === "timeline" ? <TimelineTrimPreview /> : which === "wheel" ? <WheelTimePickerPreview /> : which === "range" ? <RangeStackPreview /> : which === "strings" ? <PluckedStringsPreview /> : which === "hourglass" ? <SandHourglassPreview /> : which === "prism" ? <PrismPreview /> : which === "reveal" ? <CodeRevealPreview /> : which === "coin" ? <CoinPreview /> : which === "blackhole" ? <BlackHoleLensPreview /> : which === "pendulum" ? <ChaosPendulumPreview /> : which === "fog" ? <FoggedGlassPreview /> : which === "banner" ? <ClothBannerPreview /> : which === "flap" ? <SplitFlapBoardPreview /> : which === "mosaic" ? <MosaicGalleryPreview /> : which === "bubbles" ? <BubblePickerPreview /> : which === "transitions" ? <GLTransitionsPreview /> : which === "fold" ? <FoldedPassPreview /> : which === "genie" ? <GenieDismissPreview /> : which === "morph" ? <TextMorphPreview /> : which === "light" ? <LightPaintingPreview /> : which === "blossom" ? <BlossomQRPreview /> : which === "orbit" ? <OrbitQRPreview /> : which === "curl" ? <PageCurlPreview /> : which === "pinch" ? <PinchGalleryPreview /> : which === "chart" ? <ScrubChartPreview /> : which === "lens" ? <GlassLensPreview /> : which === "ripple" ? <RippleRevealPreview /> : which === "gooey" ? <GooeyMenuPreview /> : which === "carousel" ? <StackedCarouselPreview /> : which === "sort" ? <DragToSortPreview /> : which === "expand" ? <ExpandingCardPreview /> : which === "swipe" ? <SwipeRowPreview /> : which === "glass" ? <LiquidTabsPreview /> : which === "toast" ? <ToastStackPreview /> : which === "capsule" ? (
                  <>
                    <div className={gallery.orientation} role="group" aria-label="Capsule state">
                      {CAPSULE_STATES.map((name) => (
                        <button key={name} type="button" aria-pressed={capsule === name} onClick={() => setCapsule(name)}>
                          {capsule === name && <motion.span layoutId="capsule-pill" className={gallery.orientationPill} transition={slide} />}
                          <span className={gallery.toggleLabel}>{name[0].toUpperCase() + name.slice(1)}</span>
                        </button>
                      ))}
                    </div>
                    <div className={gallery.capsuleStage}>
                      <MorphCapsule state={capsule} onStateChange={setCapsule} content={capsuleContent} label="Focus session" descriptions={capsuleDescriptions} />
                      <p>Tap to step up. Drag down to expand and up to collapse. Grab it mid-morph.</p>
                    </div>
                  </>
                ) : (
                  <>
                <div className={gallery.orientation} role="group" aria-label="Rail orientation">
                  {(["vertical", "horizontal"] as const).map((layout) => (
                    <button key={layout} type="button" aria-pressed={orientation === layout} onClick={() => setOrientation(layout)}>
                      {orientation === layout && <motion.span layoutId="orientation-pill" className={gallery.orientationPill} transition={slide} />}
                      <span className={gallery.toggleLabel}>{layout === "vertical" ? "Vertical" : "Horizontal"}</span>
                    </button>
                  ))}
                </div>
                <div className={styles.demo}>
                  <div className={styles.demoNavigation}>
                    <PreviewRail
                      items={sections}
                      orientation={orientation}
                      activeId={active}
                      onActiveChange={setActive}
                      className="!min-h-44"
                      renderPreview={(item) => (
                        <div className={styles.railTooltip}>
                          <strong>{item.label}</strong>
                          <p>{item.description}</p>
                        </div>
                      )}
                    />
                    <p>
                      Hover or focus the rail.
                      <br />
                      Use the buttons to explore on touch.
                    </p>
                  </div>
                  <div className={styles.demoDetail} id="rail-detail">
                    <div
                      className={styles.demoButtons}
                      role="group"
                      aria-label="Select preview"
                    >
                      {sections.map((s) => (
                        <button
                          aria-pressed={active === s.id}
                          onClick={() => setActive(s.id)}
                          key={s.id}
                        >
                          {active === s.id && (
                            <motion.span layoutId="detail-pill" className={styles.detailPill} transition={slide} />
                          )}
                          <span className={styles.toggleLabel}>{s.label}</span>
                        </button>
                      ))}
                    </div>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={active}
                        initial={reduce ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className={styles.detailCard}
                      >
                        <span
                          className={styles.detailSymbol}
                          aria-hidden="true"
                        >
                          {active === "focus"
                            ? "✳"
                            : active === "listen"
                              ? "≈"
                              : "↗"}
                        </span>
                        <div>
                          <p className={styles.smallLabel}>
                            A LITTLE{" "}
                            {active === "focus"
                              ? "CLARITY"
                              : active === "listen"
                                ? "RHYTHM"
                                : "MOMENTUM"}
                          </p>
                          <h4>
                            {active === "focus"
                              ? "Give the next thing your full attention."
                              : active === "listen"
                                ? "Find a rhythm that feels like you."
                                : "Make space for something different."}
                          </h4>
                          <p>Demo content for the web Preview Rail.</p>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>
                  </>
                )}
                </>
              ) : (
                <div className={styles.sourcePanel}>
                  <div className={styles.sourceToolbar}>
                    <label id="source-file-label" htmlFor="source-file">Source file</label>
                    <SourceDropdown
                      id="source-file"
                      labelId="source-file-label"
                      options={list.map((s) => s.name)}
                      value={source}
                      onChange={(value) => {
                        setSource(value);
                        setCopied(false);
                        setCopyError(false);
                      }}
                    />
                    <button onClick={copy}>
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                      {copyError ? "Copy failed" : copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <span role="status" className={gallery.srOnly}>
                    {copyError ? "Clipboard unavailable. Select the source below and copy it manually." : copied ? "Copied" : ""}
                  </span>
                  <pre tabIndex={0} aria-label={list[source].name}>
                    <code>{list[source].code}</code>
                  </pre>
                </div>
              )}
              <div className={styles.demoFooter}>
                <span>{meta.footer}</span>
                <a href={`${REPO}/tree/main/packages/ui/src/components/${meta.folder}`}>
                  View in repository <ArrowUpRight size={15} />
                </a>
              </div>
            </div>
              </div>
            </dialog>
          </section>
          <WhatYouGet />
          <Faq />
          <Sponsor />
          <section className={styles.endnote}>
            <span aria-hidden="true">✳</span>
            <h2>
              Make the ordinary
              <br />
              feel considered.
            </h2>
            <a href={REPO}>
              Build along with Nativelet <ArrowUpRight size={18} />
            </a>
          </section>
        </main>
        <motion.footer
          className={styles.footer}
          initial="hidden"
          whileInView="shown"
          viewport={{ once: true, amount: 0.25 }}
          transition={{ staggerChildren: 0.07 }}
        >
          <div className={styles.footerTop}>
            <motion.div className={styles.footerBrand} variants={footerItem}>
              <a className={styles.wordmark} href="#">
                <span className={styles.mark}>n.</span> nativelet
              </a>
              <p>Open-source React Native interaction components by Sandeepan Nandi.</p>
            </motion.div>
            <motion.nav
              className={styles.footerCol}
              aria-label="Explore"
              variants={footerItem}
            >
              <h3>Explore</h3>
              <a href="#components">Components</a>
              <a href={`${REPO}/tree/main/packages/ui/src/components`}>
                Source <ArrowUpRight size={14} />
              </a>
            </motion.nav>
            <motion.nav
              className={styles.footerCol}
              aria-label="Project"
              variants={footerItem}
            >
              <h3>Project</h3>
              <a href={REPO}>
                <Github size={15} /> GitHub <ArrowUpRight size={14} />
              </a>
              <a href={`${REPO}/issues`}>
                Issues <ArrowUpRight size={14} />
              </a>
              <a href={`${REPO}/blob/main/LICENSE`}>
                MIT license <ArrowUpRight size={14} />
              </a>
              <a href="/sponsor">Sponsor</a>
              <a href="/terms">Terms of Service</a>
              <a href="/privacy">Privacy Policy</a>
            </motion.nav>
          </div>
          <div className={styles.footerWord} aria-hidden="true">
            {"nativelet".split("").map((letter, index) => (
              <span key={index} className={styles.footerMask}>
                <motion.span variants={footerLetter}>{letter}</motion.span>
              </span>
            ))}
          </div>
        </motion.footer>
      </div>
    </MotionConfig>
  );
                }
