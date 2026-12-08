import type { Product } from "@/lib/products";
import styles from "./Home.module.css";

export default function ProductCard({
  product: p,
  bestseller = false,
  festive = false,
}: {
  product: Product;
  /** Odluka iz intervjua: top 5 po prodaji I min. 10 komada/30 dana — vidi src/lib/home/rank.ts. */
  bestseller?: boolean;
  /** Sezonski bedž "🎄 Novogodišnji popust" — vidi HomePosebnePonude.tsx. */
  festive?: boolean;
}) {
  return (
    <a
      href={p.link}
      className={`${styles.card} ${!p.naStanju ? styles.cardMuted : ""}`}
      data-product-card
      data-naziv={p.naziv.toLowerCase()}
    >
      <div className={styles.cardImgWrap}>
        {bestseller && !!p.naStanju && (
          <span className={styles.cardBestseller}>🔥 BESTSELLER</span>
        )}
        {festive && !bestseller && !!p.naStanju && (
          <span className={styles.cardFestive}>🎄 Novogodišnji popust</span>
        )}
        {p.slike[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.slike[0]}
            alt={p.naziv}
            width={600}
            height={600}
            loading="lazy"
          />
        ) : (
          <div className={styles.cardImgPlaceholder} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
            </svg>
          </div>
        )}
        {p.badge && p.naStanju && <span className={styles.cardBadge}>{p.badge}</span>}
        {!p.naStanju && <div className={styles.cardSoldOut}>Rasprodano</div>}
      </div>
      <div className={styles.cardBody}>
        <div className={styles.cardName}>{p.naziv}</div>
        {p.naStanju ? (
          <div className={styles.cardPriceRow}>
            {p.staraCijena && (
              <span className={styles.cardPriceOld}>
                {p.staraCijena} {p.valuta}
              </span>
            )}
            <span className={styles.cardPrice}>
              {p.cijena} {p.valuta}
            </span>
          </div>
        ) : (
          <div className={styles.cardPriceRow}>
            <span className={styles.cardPrice} style={{ color: "var(--h-ink2)" }}>
              Trenutno rasprodano
            </span>
          </div>
        )}
        {p.naStanju && p.brojRecenzija > 0 ? (
          <div className={styles.cardRating}>
            <span className={styles.cardHearts} aria-hidden="true">
              ♥♥♥♥♥
            </span>
            {p.ocjena}({p.brojRecenzija} ocjena)
          </div>
        ) : null}
      </div>
    </a>
  );
}
