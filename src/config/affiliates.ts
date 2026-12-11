/**
 * Awin affiliate configuration for wagecheck.co.uk.
 *
 * Every outbound affiliate link MUST go through awin1.com/cread.php, otherwise
 * Awin has no way to attribute the click and the commission is never paid.
 * A bare link to the advertiser's site earns nothing.
 *
 * Publisher ID: 3108092. Awin profile is registered on the personal Gmail
 * address; hello@wagecheck.co.uk is live (Dec 2026) and should be used for
 * future network signups and site contact.
 */

/** Awin publisher ID for wagecheck.co.uk. */
export const AWIN_PUBLISHER_ID = '3108092';

/**
 * Awin advertiser IDs (awinmid) we have applied for.
 *
 * IMPORTANT: as of 2 December 2026 these were all still PENDING approval, not
 * joined. A pending programme tracks clicks but earns nothing until the
 * advertiser approves. Verify current status with:
 *   python ~/.hermes/skills/productivity/awin-affiliate-links/scripts/awin_api.py \
 *     programmes --relationship joined
 *
 * Fidelity runs separate programmes for ISA and SIPP, so routing has to be
 * path-aware — a SIPP link sent to the ISA programme would be attributed to
 * the wrong advertiser and not paid.
 */
export const AWIN_ADVERTISERS = {
  /** MoneySuperMarket — savings, ISAs, credit cards, mortgages, pensions. */
  moneysupermarket: '61791',
  /** Fidelity ISA. */
  fidelityIsa: '9992',
  /** Fidelity SIPP. */
  fidelitySipp: '9993',
  /**
   * World Businesses for Sale (joined Dec 2026) — global marketplace for
   * buying and selling businesses. Fits wagecheck's side-income /
   * "extra earnings" content. £1,500 AOV, 30-day cookie.
   */
  worldBusinessesForSale: '116725',
  /**
   * Moola Pro (UK) (joined Dec 2026) — open-banking finance tracking app,
   * £10.99/mo or £99.99/yr. Bounty: £6–£8 per monthly, £22–£30 per annual
   * subscription. Domain is moola-money.com (app at app.moola-money.com).
   */
  moolaPro: '127357',
} as const;

export type AwinAdvertiserId = keyof typeof AWIN_ADVERTISERS;

/**
 * Host -> advertiser programme. A URL whose host is not listed here is treated
 * as a plain outbound link and is passed through untracked.
 */
const HOST_TO_ADVERTISER: Record<string, AwinAdvertiserId> = {
  'www.moneysupermarket.com': 'moneysupermarket',
  'moneysupermarket.com': 'moneysupermarket',
  'www.fidelity.co.uk': 'fidelityIsa',
  'fidelity.co.uk': 'fidelityIsa',
  'worldbusinessesforsale.com': 'worldBusinessesForSale',
  'www.worldbusinessesforsale.com': 'worldBusinessesForSale',
  'moola-money.com': 'moolaPro',
  'app.moola-money.com': 'moolaPro',
  'www.moola-money.com': 'moolaPro',
};

/**
 * Path overrides for hosts that run more than one programme. Checked before
 * the host default.
 *
 * These MUST be scoped to a host. An unscoped path rule would also catch
 * MoneySuperMarket's own /isas/ and /pensions/ paths and misattribute them
 * to the Fidelity programmes, which is money paid to the wrong advertiser.
 */
const PATH_TO_ADVERTISER: {
  host: string;
  match: RegExp;
  advertiser: AwinAdvertiserId;
}[] = [
  { host: 'www.fidelity.co.uk', match: /^\/sipp/, advertiser: 'fidelitySipp' },
  { host: 'www.fidelity.co.uk', match: /^\/pension/, advertiser: 'fidelitySipp' },
  { host: 'www.fidelity.co.uk', match: /^\/isa/, advertiser: 'fidelityIsa' },
];

/**
 * Awin ClickRef rules: max 50 characters, lowercase, and none of
 * `# + " ; & | '`. Anything else gets stripped.
 *
 * Source: https://success.awin.com/s/article/What-is-click-reference-and-what-can-I-use-this-for
 */
function sanitizeClickRef(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._~-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
}

/** Turn a page path into a short, stable slug for use inside a ClickRef. */
export function pageSlug(pathname: string): string {
  return (
    pathname
      .replace(/^\/+|\/+$/g, '')
      .replace(/\/+/g, '-')
      .replace(/[^a-zA-Z0-9._~-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'home'
  );
}

/**
 * Build an Awin tracking deep link.
 *
 * @param destination  The advertiser URL to land on (deep-linked to the exact
 *                      product page where the advertiser allows it).
 * @param clickRef     Where the click came from, e.g. `salary-calculator-savings`.
 *                      Goes into ClickRef2, NOT ClickRef1 — see below.
 * @param sourcePage   Full URL of the referring wagecheck page. Awin stores this
 *                      in the `publisher_url` column of the transaction report.
 */
export function awinLink(
  destination: string,
  clickRef: string,
  sourcePage?: string,
): string {
  const advertiser = advertiserForUrl(destination);
  if (!advertiser) return destination;

  const awinmid = AWIN_ADVERTISERS[advertiser];
  const params = new URLSearchParams({
    awinmid,
    awinaffid: AWIN_PUBLISHER_ID,
    // Our placement slug goes in ClickRef2, not ClickRef1.
    //
    // Only ClickRef1 is transmitted to the advertiser's landing page — ClickRef2
    // through ClickRef6 stay private to our own reports and the Publisher API.
    // MoneySuperMarket (61791) explicitly asks publishers to leave ClickRef1
    // free so its own click appends survive validation; a click whose appends
    // are disturbed can be declined. Putting our slug in ClickRef1 risks that,
    // and it buys us nothing: we read ClickRef data from exports and the
    // Publisher API either way.
    //
    // Source: https://success.awin.com/s/article/What-is-click-reference-and-what-can-I-use-this-for
    clickref2: sanitizeClickRef(clickRef),
    ued: destination,
  });

  if (sourcePage) {
    // `extr` is Awin's parameter for the referring page URL.
    // Source: https://success.awin.com/s/article/What-is-click-reference-and-what-can-I-use-this-for
    params.set('extr', sourcePage);
  }

  return `https://www.awin1.com/cread.php?${params.toString()}`;
}

/**
 * Which Awin programme (if any) owns this destination URL.
 * Returns null for links we should not wrap (internal links, non-Awin hosts).
 */
export function advertiserForUrl(
  destination: string,
): AwinAdvertiserId | null {
  try {
    const url = new URL(destination);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase();
    const hostDefault = HOST_TO_ADVERTISER[host];
    if (!hostDefault) return null;
    for (const rule of PATH_TO_ADVERTISER) {
      if (rule.host === host && rule.match.test(url.pathname)) {
        return rule.advertiser;
      }
    }
    return hostDefault;
  } catch {
    return null;
  }
}
