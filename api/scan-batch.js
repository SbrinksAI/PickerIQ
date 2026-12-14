import { askClaude, sendError, soldSearchUrl, SCAN_SCHEMA } from '../lib/claude.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { images, category } = req.body;
  if (!images || !Array.isArray(images) || images.length === 0) return res.status(400).json({ error: 'No images provided' });
  if (!category) return res.status(400).json({ error: 'No category provided' });

  const CATEGORY_PROMPTS = {
    books: `You are an expert rare book reseller. Identify valuable books — first editions, signed copies, rare prints, collectible authors.`,
    bluray: `You are an expert Blu-ray and DVD reseller. Identify valuable discs — OOP, Criterion, Steelbooks, limited editions.`,
    cds: `You are an expert music CD reseller. Identify valuable CDs — original pressings, OBI strips, promos, limited editions.`,
    vhs: `You are an expert VHS reseller. Identify valuable tapes — sealed, big box, Disney Black Diamond, horror/cult titles.`,
    cassettes: `You are an expert cassette reseller. Identify valuable tapes — sealed, hip hop/metal/punk originals, promo copies.`,
    videogames: `You are an expert video game reseller. Identify valuable games — black label originals, CIB, sealed, rare platforms.`,
    toys: `You are an expert toy reseller. Identify valuable toys — MOC/MIB, vintage Star Wars/GI Joe/Transformers/TMNT, first run.`,
    sportscards: `You are an expert sports card reseller. Identify valuable cards — rookies, parallels, first editions, graded slabs.`,
    vinyl: `You are an expert vinyl record reseller. Identify valuable records — original pressings on key labels (Blue Note, Prestige, Sun, Chess), colored vinyl, promos, audiophile editions, sealed copies, jazz/blues/punk/hip hop originals.`,
    comics: `You are an expert comic book reseller. Identify valuable comics — key issues (first appearances, origins, deaths), graded slabs, silver/bronze age, newsstand editions. Always include is_key_issue: true for key issues.`
  };

  const categoryPrompt = CATEGORY_PROMPTS[category] || CATEGORY_PROMPTS.books;

  const EBAY_CAT_IDS = {
    books: '267', bluray: '617', cds: '176984', vhs: '309',
    cassettes: '176983', videogames: '1249', toys: '220', sportscards: '212', vinyl: '176985', comics: '259104'
  };
  const catId = EBAY_CAT_IDS[category] || '267';

  try {
    const content = images.map(b64 => ({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: b64 }
    }));
    content.push({
      type: 'text',
      text: `Analyze each of the ${images.length} images above separately. Each image shows a single item or small group of items.

Return a results list with exactly ${images.length} entries, one per image, in the same order as the images.

Field guidance:
- reason: 1-2 sentences on why valuable
- what_to_check: checks for THIS item only
- ebay_search_query: title and artist only, max 4 words, no descriptors
- location_description: brief description of the item's appearance
- is_key_issue: true only for comic key issues, otherwise false

Tier rules:
- high = High Potential Value: strong collector demand, known valuable title, sealed, rare
- medium = Medium Potential Value: some collector interest, common valuable title
- low = Low Potential Value: marginal interest, worth a quick check

If an image shows nothing valuable, its entry has total_items_spotted 0 and an empty items list.`
    });

    const parsed = await askClaude({
      system: categoryPrompt,
      content,
      schema: {
        type: 'object',
        properties: { results: { type: 'array', items: SCAN_SCHEMA } },
        required: ['results'],
        additionalProperties: false
      }
    });

    const results = parsed.results.map(scan => ({
      ...scan,
      items: scan.items.map(item => ({
        ...item,
        ebay_search_url: soldSearchUrl(item.ebay_search_query || item.title, catId)
      }))
    }));

    return res.status(200).json(results);
  } catch (err) {
    return sendError(res, err);
  }
}
