import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FIELD_ORDER, META, type ComponentId } from "../component-registry";
import { CodePanel } from "./code-panel";
import { ComponentSidebar } from "./sidebar";
import { Stage } from "./stage";
import styles from "./component-page.module.css";

const REPO = "https://github.com/sandeepannandi/Nativelet";
const SITE = "https://nativelet.netlify.app";
const UI = path.join(process.cwd(), "packages/ui/src/components");

const COVERS: Partial<Record<ComponentId, string>> = {
  jenga: "/jenga-cover.svg",
  cube: "/cube-cover.svg",
  tear: "/tear-cover.svg",
  roulette: "/roulette-cover.svg",
  origami: "/origami-cover.svg",
  dice: "/dice-cover.svg",
  burn: "/burn-cover.svg",
  patchbay: "/patchbay-cover.svg",
  slingshot: "/slingshot-cover.svg",
  liquidrefresh: "/liquid-refresh-cover.svg",
  soapbubble: "/soap-bubble-cover.svg",
  lavalamp: "/lava-lamp-cover.svg",
  storm: "/storm-rod-cover.svg",
  forcechains: "/force-chains-cover.png",
  mach: "/mach-cone-cover.png",
  bookshelf: "/bookshelf-cover.png",
  cardwallet: "/card-wallet-cover.png",
  tapemeasure: "/tape-measure-cover.png",
  mirror: "/anamorphic-mirror-cover.png",
  tensegrity: "/tensegrity-table-cover.png",
  upload: "/upload-morph-cover.svg",
  schrodinger: "/schrodinger-tank-cover.svg",
  pottery: "/pottery-cover.svg",
  gyro: "/gyroscope-cover.svg",
  zipper: "/zipper-cover.svg",
  waitlistenvelope: "/waitlist-envelope-cover.png",
};

/* One line for the top of the page, in the component's own words. */
const LEDE: Partial<Record<ComponentId, string>> = {
  waitlistenvelope: "An email field on a slip of paper under an envelope closed with a wax seal: press the key, the brass stamp cracks the seal, the flap swings open and the card comes out with the address on it.",
  scratchcard: "A grained metal scratch card with a foil strip you rub off with a cursor to uncover the code.",
};

const IDS = Object.keys(META) as ComponentId[];

export const dynamicParams = false;

export function generateStaticParams() {
  return IDS.map((id) => ({ id }));
}

function sentences(note: string): string[] {
  return note.split(/(?<=[.!?])\s+(?=[A-Z])/);
}

function lede(id: ComponentId, note: string): string {
  const fixed = LEDE[id];
  if (fixed) return fixed;
  const rest = sentences(note).filter((s) => !/^Original React Native/.test(s));
  const first = rest[0] ?? note;
  return first.length > 200 ? first.slice(0, 197).replace(/[,;:\s]+$/, "") + "..." : first;
}

function interaction(id: ComponentId, note: string): string {
  const top = LEDE[id] ?? "";
  const rest = sentences(note).filter(
    (s) => !/^Original React Native/.test(s) && !/^Honest limits:/.test(s) && !/^Controls that change/.test(s) && !(top && top.startsWith(s.slice(0, 40))),
  );
  const out: string[] = [];
  let len = 0;
  for (const s of rest.slice(1)) {
    if (len + s.length > 420) break;
    out.push(s);
    len += s.length;
  }
  return out.join(" ") || rest[0] || note;
}

/* The largest .tsx in the component's folder is its own source: the one file
   someone would copy first. */
function source(id: ComponentId): { file: string; code: string } | null {
  const folder = path.join(UI, META[id].folder);
  try {
    const files = fs.readdirSync(folder).filter((f) => f.endsWith(".tsx"));
    if (files.length === 0) return null;
    const best = files
      .map((f) => ({ f, size: fs.statSync(path.join(folder, f)).size }))
      .sort((a, b) => b.size - a.size)[0];
    return { file: best.f, code: fs.readFileSync(path.join(folder, best.f), "utf8") };
  } catch {
    return null;
  }
}

export function generateMetadata({ params }: { params: { id: string } }): Metadata {
  const meta = META[params.id as ComponentId];
  if (!meta) return {};
  const title = `${meta.title} - React Native Skia component`;
  const description = lede(params.id as ComponentId, meta.note).slice(0, 158);
  return {
    title,
    description,
    alternates: { canonical: `/components/${params.id}` },
    openGraph: { title: `${meta.title} | Nativelet`, description, url: `${SITE}/components/${params.id}`, type: "article" },
    twitter: { card: "summary_large_image", title: `${meta.title} | Nativelet`, description },
  };
}

export default function ComponentPage({ params }: { params: { id: string } }) {
  const id = params.id as ComponentId;
  const meta = META[id];
  if (!meta) notFound();
  const src = source(id);
  const items = IDS.map((i) => ({ id: i, title: META[i].title, number: META[i].number, field: META[i].field })).sort(
    (a, b) => FIELD_ORDER.indexOf(a.field) - FIELD_ORDER.indexOf(b.field) || Number(b.number) - Number(a.number),
  );
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Nativelet", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: "Components", item: `${SITE}/#components` },
          { "@type": "ListItem", position: 3, name: meta.title, item: `${SITE}/components/${id}` },
        ],
      },
      {
        "@type": "SoftwareSourceCode",
        name: `${meta.title} - Nativelet component`,
        description: lede(id, meta.note),
        codeRepository: `${REPO}/tree/main/packages/ui/src/components/${meta.folder}`,
        programmingLanguage: "TypeScript",
        runtimePlatform: "React Native",
        license: "https://opensource.org/licenses/MIT",
        author: { "@type": "Person", name: "Sandeepan Nandi", url: "https://github.com/sandeepannandi" },
      },
    ],
  };
  return (
    <div className={styles.page}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ComponentSidebar current={id} items={items} />
      <main className={styles.main}>
        <Stage id={id} cover={COVERS[id]} title={meta.title} />
        <h1 className={styles.title}>{meta.title}</h1>
        <p className={styles.lede}>{lede(id, meta.note)}</p>
        <div className={styles.sections}>
          <section>
            <div className={styles.secLabel}>Interaction type</div>
            <p className={styles.secBody}>{interaction(id, meta.note)}</p>
          </section>
          <section>
            <div className={styles.secLabel}>Dependencies</div>
            <p className={styles.secBody}>
              {id === "waitlistenvelope" || id === "scratchcard" ? (
                <>
                  <code>@shopify/react-native-skia</code>, <code>react-native-gesture-handler</code>. The web preview draws the same scene with Canvas2D and needs neither.
                </>
              ) : (
                <>
                  <code>@shopify/react-native-skia</code>, <code>react-native-gesture-handler</code>. The web preview draws the same scene with Canvas2D and needs neither.
                </>
              )}
            </p>
          </section>
          <section>
            <div className={styles.secLabel}>Install</div>
            <p className={styles.secBody}>
              Copy <code>packages/ui/src/components/{meta.folder}/</code> from{" "}
              <a href={`${REPO}/tree/main/packages/ui/src/components/${meta.folder}`}>the repository</a> and keep the LICENSE file with it. MIT licensed.
            </p>
          </section>
        </div>
        {src ? <CodePanel file={src.file} source={src.code} /> : null}
      </main>
    </div>
  );
}
