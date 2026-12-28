"use client";
import { ScratchCardPreview } from "../scratch-card";
import { WaitlistEnvelopePreview } from "../waitlist-envelope";
import styles from "./component-page.module.css";

export function Stage({ id, cover, title }: { id: string; cover?: string; title: string }) {
  return (
    <div className={styles.stage}>
      <div className={styles.stageBar}>
        <a className={styles.chip} href="#source">Get code</a>
        <a className={styles.chip} href="https://github.com/sandeepannandi/Nativelet" target="_blank" rel="noreferrer">GitHub</a>
      </div>
      {id === "waitlistenvelope" ? (
        <WaitlistEnvelopePreview />
      ) : id === "scratchcard" ? (
        <ScratchCardPreview />
      ) : cover ? (
        <img className={styles.cover} src={cover} alt={`${title} preview`} />
      ) : (
        <span className={styles.stageNote}>No web preview for this one yet.</span>
      )}
      <span className={styles.stageNote}>React · Canvas2D adapter · the native component is the same drawing</span>
    </div>
  );
}
