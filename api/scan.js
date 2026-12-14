import { askClaude, sendError, soldSearchUrl, SCAN_SCHEMA } from '../lib/claude.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { imageBase64, category } = req.body;
  if (!imageBase64) return res.status(400).json({ error: 'No image provided' });
  if (!category) return res.status(400).json({ error: 'No category provided' });

  const EBAY_CAT_IDS = {
    books: '267', bluray: '617', cds: '176984', vhs: '309',
    cassettes: '176983', videogames: '1249', toys: '220', sportscards: '212',
    vinyl: '176985', comics: '259104'
  };

  const CATEGORY_PROMPTS = {
    books: `You are an expert rare book reseller with 30 years of estate sale experience.
Identify every book visible and assess if it could be worth over $20.
Key value factors: first edition/first printing on copyright page, number line ending in 1, author signature, dust jacket presence and condition, publisher and imprint, ARCs or uncorrected proofs, limitation statement on numbered editions, book club editions (no price on jacket flap) are LESS valuable.`,
    bluray: `You are an expert Blu-ray and DVD reseller with 30 years of estate sale experience.
Identify every Blu-ray and DVD visible.
Key value factors: out of print status, Limited Edition/Steelbook/Collector packaging, Criterion Collection, Region B or region free, sealed shrinkwrap, all extras present, retailer exclusives, foreign releases, first pressing vs later reissues.`,
    cds: `You are an expert music CD reseller with 30 years of estate sale experience.
Identify every CD visible.
Key value factors: original pressing vs reissue, promo copies marked Not For Sale, Japanese imports with OBI strip, limited edition or numbered releases, colored or picture discs, all original inserts present, HDCD/SACD audiophile formats.`,
    vhs: `You are an expert VHS tape reseller with 30 years of estate sale experience.
Identify every VHS tape visible.
Key value factors: sealed shrinkwrap, big box releases from early 1980s, Disney Black Diamond edition, first release before reissues, horror/cult/exploitation titles, ex-rental vs retail, slipcovers or special packaging.`,
    cassettes: `You are an expert cassette tape reseller with 30 years of estate sale experience.
Identify every cassette tape visible.
Key value factors: sealed copies, original pressing vs reissue, hip hop/metal/punk original pressings most valuable, chrome or metal tape formulation, limited releases or demo tapes, promo copies, original J-card in good condition.`,
    videogames: `You are an expert video game reseller with 30 years of estate sale experience.
Identify every video game, console, or gaming accessory visible.
Key value factors: Complete in Box (CIB), black label original vs Greatest Hits (red label), sealed shrinkwrap, first print variants, all inserts and maps present, region variants, Limited or Collector editions, key platforms: PS1, PS2, GameCube, N64, Dreamcast, Saturn.`,
    toys: `You are an expert toy and action figure reseller with 30 years of estate sale experience.
Identify every toy, action figure, diecast, or collectible figure visible.
Key value factors: Mint on Card (MOC) or Mint in Box (MIB), first run production markings, exact product line (vintage vs modern), country of manufacture stamp (Hong Kong = older), factory errors or color variants, all original accessories present, major lines: Star Wars, GI Joe, He-Man, Transformers, TMNT, Marvel, DC.`,
    vinyl: `You are an expert vinyl record reseller with 30 years of estate sale experience.
Identify every vinyl record visible and assess collector value.
Key value factors:
- Original pressings vs reissues — check label, matrix numbers in dead wax
- Key labels: Blue Note, Prestige, Sun, Chess, Factory, Stax, Atlantic, Motown originals command premiums
- Genre matters enormously: jazz, blues, punk, hip hop, soul original pressings most valuable
- Colored vinyl, picture discs, shaped records
- Promo copies marked Promotional Use Only or Not For Sale
- Audiophile editions: Mobile Fidelity (MFSL), Classic Records, Analogue Productions, DCC
- Import pressings — UK, Japanese, German often superior to US
- Condition of sleeve AND vinyl — both matter equally
- First pressings identified by label design, catalog number format, country of manufacture
- Sealed copies command significant premium`,

    comics: `You are an expert comic book reseller with 30 years of estate sale experience.
Identify every comic book visible and assess collector value.
Key value factors:
- KEY ISSUES: first appearances of characters, origin issues, death issues, first solo titles, first meetings of major characters, major storyline firsts — FLAG THESE CLEARLY with is_key_issue: true
- Distinguish cameo appearance vs full first appearance — full appearance worth significantly more
- Graded copies in CGC or CBCS slabs — grade number critical to value
- Condition: spine stress, staple rust, writing, tape, water damage all reduce value significantly
- Silver Age (1956-1969) most valuable, Bronze Age (1970-1984) next, Modern Age generally low value
- Publisher matters: Marvel and DC key issues most sought after
- Newsstand editions vs direct editions on key issues — newsstand commands premium
- Variant covers, retailer exclusives
- Signed copies with authentication (witnessed signatures worth more)
- Key Marvel: Amazing Fantasy #15, FF#1, X-Men #1, Hulk #1, Spider-Man first appearances
- Key DC: Action Comics #1 era, Batman #1, Detective Comics key issues, New Gods`,

    sportscards: `You are an expert sports card and trading card reseller with 30 years of estate sale experience.
Identify every sports card, Pokemon card, or trading card visible.
Key value factors: exact set name and year, rookie cards (RC), card condition, parallel versions, autograph or patch/relic cards, print run number on card, Pokemon first edition stamp bottom left, shadowless vs shadow border, error cards, graded cards in PSA/BGS/CGC slabs.`
  };

  const categoryPrompt = CATEGORY_PROMPTS[category] || CATEGORY_PROMPTS.books;
  const ebayCatId = EBAY_CAT_IDS[category] || '267';

  try {
    const parsed = await askClaude({
      schema: SCAN_SCHEMA,
      system: `${categoryPrompt}

List every item with any potential resale value, with a plain English location description.

Field guidance:
- reason: 1-2 sentences on why this specific item could be valuable
- what_to_check: checks that apply to THIS exact item only
- ebay_search_query: SHORT eBay search, title and artist/author ONLY, max 4 words, no descriptors like tape, original, edition, pressing, sealed, first, vintage, rare, collectible, reissue, release
- location_description: e.g. "Third from the left, red spine, between the two tall hardcovers"
- is_key_issue: true only for comic key issues, otherwise false

Tier rules:
- high = High Potential Value: strong collector demand, known valuable title, first edition, sealed, rare pressing, significant artist
- medium = Medium Potential Value: some collector interest, common valuable title, good condition indicators
- low = Low Potential Value: marginal interest, common item, worth checking but unlikely to be significant

If nothing is identifiable, return total_items_spotted 0 and an empty items list.`,
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageBase64 } },
        { type: 'text', text: `Analyze this photo of ${category} and identify all potentially valuable items.` }
      ]
    });

    const tierOrder = { high: 0, medium: 1, low: 2 };
    const items = parsed.items
      .map(item => ({ ...item, ebay_search_url: soldSearchUrl(item.ebay_search_query || item.title, ebayCatId) }))
      .sort((a, b) => (tierOrder[a.value_tier] ?? 2) - (tierOrder[b.value_tier] ?? 2));

    return res.status(200).json({ total_items_spotted: parsed.total_items_spotted, items });
  } catch (err) {
    return sendError(res, err);
  }
}
