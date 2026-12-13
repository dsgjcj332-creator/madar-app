import type { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ALLOWED_IMAGE_MIME_TYPES } from './config.ts';

const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'PLACEHOLDER_API_KEY') {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const productSchema = {
  type: Type.OBJECT,
  properties: {
    moderation: {
      type: Type.OBJECT,
      description: 'Mandatory policy compliance decision BEFORE listing products.',
      properties: {
        allowed: {
          type: Type.BOOLEAN,
          description:
            'Return false if image shows women apparel/fashion/dresses/lingerie/swimwear, female fashion models, immodest/revealing outfits, alcohol, tobacco/vape/shisha, gambling, or inappropriate imagery. Return true for furniture, decor, desk/electronics, coffee/kitchenware, perfume/skincare bottles without immodest people, men accessories/watches/attire, tools, groceries.',
        },
        violationCategory: {
          type: Type.STRING,
          description:
            'Empty string when allowed is true; otherwise one of: women_fashion, immodest_content, alcohol_tobacco, gambling_prohibited, inappropriate',
        },
        reason: {
          type: Type.STRING,
          description:
            'Empty string when allowed is true; otherwise a clear, polite Arabic explanation referencing the ethical content policy.',
        },
      },
      required: ['allowed', 'violationCategory', 'reason'],
    },
    products: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Product name in Arabic' },
          description: { type: Type.STRING, description: 'Short product description in Arabic' },
          price: { type: Type.NUMBER, description: 'Estimated current price in the requested currency' },
          compareAtPrice: {
            type: Type.NUMBER,
            description: 'Optional original price before discount only if higher than price or a sale tag is visible',
          },
          unit: {
            type: Type.STRING,
            description: 'Arabic selling unit such as قطعة, لتر, مل, كجم, جم, متر, علبة, عبوة, طاقم, زوج',
          },
          unitValue: {
            type: Type.NUMBER,
            description: 'Numeric package quantity matching the unit (e.g. 1, 1.5, 500)',
          },
          category: { type: Type.STRING, description: 'Product category in Arabic' },
          brand: { type: Type.STRING, description: 'Visible brand name if identifiable' },
          material: { type: Type.STRING, description: 'Likely primary material in Arabic (e.g. خشب MDF, قطن, زجاج)' },
          dimensions: { type: Type.STRING, description: 'Estimated dimensions in Arabic if relevant (e.g. 120×60×75 سم)' },
          sizes: {
            type: Type.ARRAY,
            description: 'Logical selectable size/dimension/capacity options in Arabic or standard codes when applicable',
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'Size label such as M, L, XL, 120×60 سم, 500 مل, 1 لتر' },
              },
              required: ['label'],
            },
          },
          colors: {
            type: Type.ARRAY,
            description: 'Visible main color(s) of this product with Arabic name and 6-digit hex code',
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING, description: 'Color name in Arabic' },
                hex: { type: Type.STRING, description: 'Hex color code like #0F172A' },
              },
              required: ['name', 'hex'],
            },
          },
          confidence: { type: Type.NUMBER, description: 'Confidence level 0-1' },
          stockStatus: {
            type: Type.STRING,
            enum: ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'],
            description: 'Estimate stock level visually',
          },
          x: {
            type: Type.NUMBER,
            description: 'Horizontal center position of this product on the image as percentage 5 to 95',
          },
          y: {
            type: Type.NUMBER,
            description: 'Vertical center position of this product on the image as percentage 5 to 95',
          },
        },
        required: ['name', 'description', 'price', 'unit', 'category', 'stockStatus', 'x', 'y'],
      },
    },
    summary: { type: Type.STRING, description: 'Short Arabic summary of this bundle or shelf' },
  },
  required: ['moderation', 'products', 'summary'],
};

const ETHICAL_SYSTEM_INSTRUCTION = `You are Madar's AI Commerce Moderator & Product Extractor.
FIRST, strictly evaluate whether the image complies with Madar's Ethical Content Charter:
- REJECT (moderation.allowed = false):
  1. Women's clothing, dresses, skirts, abayas, lingerie, swimwear, women's fashion lookbooks, female models, or female clothing mannequins/flatlays.
  2. Any revealing, immodest, or suggestive human figures.
  3. Alcohol/wine/spirits, tobacco/cigarettes/vapes/hookah, gambling/betting, pork, or inappropriate adult items.
- ALLOW (moderation.allowed = true):
  Home furniture, decor, lighting, kitchen & coffee gear, electronics & desk setups, skincare/perfume bottles & jars (without immodest models), men's watches/accessories/classic attire, tools, automotive accessories, and general groceries.
If moderation.allowed is false, set violationCategory and a clear polite Arabic reason explaining why the image cannot be uploaded under Madar's ethical commerce policy, and return an empty products array.`;

interface ModerationDecision {
  allowed?: unknown;
  violationCategory?: unknown;
  reason?: unknown;
}

interface RawProduct {
  name?: unknown;
  description?: unknown;
  price?: unknown;
  compareAtPrice?: unknown;
  unit?: unknown;
  unitValue?: unknown;
  category?: unknown;
  brand?: unknown;
  material?: unknown;
  dimensions?: unknown;
  sizes?: unknown;
  colors?: unknown;
  confidence?: unknown;
  stockStatus?: unknown;
  x?: unknown;
  y?: unknown;
}

const normalizeStockStatus = (value: unknown): 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' => {
  if (value === 'LOW_STOCK' || value === 'OUT_OF_STOCK' || value === 'IN_STOCK') {
    return value;
  }
  return 'IN_STOCK';
};

const clampCoord = (value: unknown, fallback: number): number => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(95, Math.max(5, Math.round(value * 10) / 10));
  }
  return fallback;
};

export const handleAnalyzeStore = async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        base64Image?: unknown;
        mimeType?: unknown;
        currency?: unknown;
        storeType?: unknown;
      } | undefined;

      if (!body || typeof body.base64Image !== 'string' || body.base64Image.trim().length === 0) {
        res.status(400).json({ error: 'بيانات الصورة مطلوبة للتحليل.' });
        return;
      }

      const rawImage = body.base64Image.trim();
      const base64Data = rawImage.replace(/^data:[^;]+;base64,/, '');

      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64Data) || base64Data.length > 20 * 1024 * 1024) {
        res.status(400).json({ error: 'صيغة الصورة غير صالحة أو حجمها كبير جداً.' });
        return;
      }

      const requestedMime = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
      const mimeType = ALLOWED_IMAGE_MIME_TYPES.has(requestedMime) ? requestedMime : 'image/jpeg';
      const currency =
        typeof body.currency === 'string' && ['SAR', 'EGP', 'AED', 'KWD', 'USD'].includes(body.currency)
          ? body.currency
          : 'EGP';
      const storeTypeHint =
        typeof body.storeType === 'string' && body.storeType.trim()
          ? `Store vertical: ${body.storeType.trim().slice(0, 100)}. `
          : '';

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: `${storeTypeHint}Step 1: Verify ethical policy compliance cleanly in moderation.allowed. Step 2 (only if allowed=true): Analyze this retail shelf, room bundle, desk, or product scene. Identify all distinct sellable products visible (up to 15). For each product return its Arabic name, short Arabic description, estimated current price in ${currency}, optional compareAtPrice only if a discount/original price is visible, accurate Arabic selling unit (قطعة, لتر, مل, كجم, جم, متر, علبة, عبوة, طاقم, زوج) and unitValue, Arabic category, visible brand/material/dimensions when identifiable, visible color(s) with Arabic name and hex code, standard selectable sizes/dimensions/capacities when appropriate for the item, stockStatus, and accurate (x, y) percentage coordinates (5 to 95) pointing directly at where that item sits in the image.`,
            },
          ],
        },
        config: {
          systemInstruction: ETHICAL_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: productSchema,
        },
      });

      const text = response.text;
      if (!text) {
        res.status(502).json({ error: 'لم يتم استلام استجابة من خدمة الذكاء الاصطناعي.' });
        return;
      }

      const cleanedText = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      const parsed = JSON.parse(cleanedText) as {
        moderation?: ModerationDecision;
        products?: RawProduct[];
        summary?: unknown;
      };

      if (parsed.moderation && parsed.moderation.allowed === false) {
        const reason =
          typeof parsed.moderation.reason === 'string' && parsed.moderation.reason.trim()
            ? parsed.moderation.reason.trim()
            : 'عذراً، هذه الصورة تخالف ميثاق المحتوى الملتزم في مدار (يُمنع رفع الملابس النسائية أو الصور غير المحتشمة أو السلع المحظورة).';
        const violationCategory =
          typeof parsed.moderation.violationCategory === 'string'
            ? parsed.moderation.violationCategory
            : 'policy_violation';
        res.status(422).json({
          error: reason,
          policyRejected: true,
          violationCategory,
        });
        return;
      }

      const rawProducts = Array.isArray(parsed.products) ? parsed.products : [];
      const now = Date.now();

      const productsWithIds = rawProducts.slice(0, 40).map((p, index) => {
        const price =
          typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0 ? p.price : 0;
        const capRaw =
          typeof p.compareAtPrice === 'number' && Number.isFinite(p.compareAtPrice)
            ? p.compareAtPrice
            : 0;
        const sizes = Array.isArray(p.sizes)
          ? p.sizes
              .slice(0, 12)
              .map((s, sIdx) => {
                const label =
                  typeof s === 'object' && s !== null && 'label' in s
                    ? String((s as { label?: unknown }).label || '').trim().slice(0, 48)
                    : '';
                return label ? { id: `sz_${now}_${index}_${sIdx}`, label } : null;
              })
              .filter((v): v is { id: string; label: string } => v !== null)
          : [];
        const colors = Array.isArray(p.colors)
          ? p.colors
              .slice(0, 10)
              .map((c, cIdx) => {
                if (typeof c !== 'object' || c === null) return null;
                const name = String((c as { name?: unknown }).name || '').trim().slice(0, 40);
                const hexRaw = String((c as { hex?: unknown }).hex || '').trim();
                const hex = /^#[0-9a-fA-F]{6}$/.test(hexRaw) ? hexRaw : '#0F172A';
                return name ? { id: `clr_${now}_${index}_${cIdx}`, name, hex } : null;
              })
              .filter((v): v is { id: string; name: string; hex: string } => v !== null)
          : [];

        return {
          id: `prod_${now}_${index}`,
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'منتج',
          description: typeof p.description === 'string' ? p.description.trim() : '',
          price,
          ...(capRaw > price ? { compareAtPrice: capRaw } : {}),
          unit: typeof p.unit === 'string' && p.unit.trim() ? p.unit.trim().slice(0, 32) : 'قطعة',
          unitValue:
            typeof p.unitValue === 'number' && Number.isFinite(p.unitValue) && p.unitValue > 0
              ? p.unitValue
              : 1,
          category: typeof p.category === 'string' && p.category.trim() ? p.category.trim() : 'عام',
          ...(typeof p.brand === 'string' && p.brand.trim()
            ? { brand: p.brand.trim().slice(0, 80) }
            : {}),
          ...(typeof p.material === 'string' && p.material.trim()
            ? { material: p.material.trim().slice(0, 120) }
            : {}),
          ...(typeof p.dimensions === 'string' && p.dimensions.trim()
            ? { dimensions: p.dimensions.trim().slice(0, 80) }
            : {}),
          ...(sizes.length > 0 ? { sizes } : {}),
          ...(colors.length > 0 ? { colors } : {}),
          confidence:
            typeof p.confidence === 'number' && Number.isFinite(p.confidence)
              ? Math.min(1, Math.max(0, p.confidence))
              : 0.85,
          stockStatus: normalizeStockStatus(p.stockStatus),
          x: clampCoord(p.x, 20 + ((index * 17) % 60)),
          y: clampCoord(p.y, 25 + ((index * 23) % 50)),
          sku: '',
          externalProductId: '',
          productUrl: '',
        };
      });

      res.json({
        products: productsWithIds,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : 'تم تحليل المشهد وتحديد المنتجات بنجاح',
      });
    } catch (error) {
      const err = error as Error & { status?: number; statusCode?: number };
      console.error('Server-side AI analysis failed:', err.message);

      const status = err.status || err.statusCode || 500;
      if (status === 429) {
        res.status(429).json({
          error: 'تم تجاوز حد الاستخدام المؤقت. يرجى المحاولة بعد قليل أو التحقق من إعدادات المفتاح.',
        });
        return;
      }
      if (status === 400 || status === 403) {
        res.status(status).json({
          error: 'تعذر التحقق من مفتاح API على الخادم. يرجى مراجعة Settings > Secrets.',
        });
        return;
      }

      res.status(500).json({
        error: 'فشل في تحليل الصورة. يرجى المحاولة مرة أخرى.',
      });
    }
};

const autoMatchSchema = {
  type: Type.OBJECT,
  properties: {
    matches: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          productId: { type: Type.STRING, description: 'ID of the hotspot product from sceneProducts' },
          catalogId: { type: Type.STRING, description: 'ID of the matching item from catalogItems' },
          confidence: { type: Type.NUMBER, description: 'Match confidence between 0 and 1' },
          reason: { type: Type.STRING, description: 'Brief Arabic reason for this match' },
        },
        required: ['productId', 'catalogId', 'confidence', 'reason'],
      },
    },
  },
  required: ['matches'],
};

interface CompactMatchInput {
  id: string;
  name: string;
  category: string;
  price: number;
  sku: string;
}

export const handleAutoMatchCatalog = async (req: Request, res: Response) => {
  try {
    const { verifyFirebaseUser } = await import('./authVerify.ts');
    const authUser = await verifyFirebaseUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول لاستخدام المطابقة الذكية.' });
      return;
    }

    const body = req.body as {
      products?: unknown;
      catalog?: unknown;
    } | undefined;

    if (!body || !Array.isArray(body.products) || !Array.isArray(body.catalog)) {
      res.status(400).json({ error: 'بيانات المنتجات والكتالوج مطلوبة للمطابقة.' });
      return;
    }

    const sceneProducts: CompactMatchInput[] = body.products
      .slice(0, 40)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const r = item as Record<string, unknown>;
        const id = typeof r.id === 'string' ? r.id.trim().slice(0, 128) : '';
        const name = typeof r.name === 'string' ? r.name.trim().slice(0, 160) : '';
        if (!id || !name) return null;
        return {
          id,
          name,
          category: typeof r.category === 'string' ? r.category.trim().slice(0, 80) : 'عام',
          price: Number.isFinite(Number(r.price)) ? Number(r.price) : 0,
          sku: typeof r.sku === 'string' ? r.sku.trim().slice(0, 100) : '',
        };
      })
      .filter((x): x is CompactMatchInput => x !== null);

    const catalogItems: CompactMatchInput[] = body.catalog
      .slice(0, 150)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const r = item as Record<string, unknown>;
        const id = typeof r.id === 'string' ? r.id.trim().slice(0, 128) : '';
        const name = typeof r.name === 'string' ? r.name.trim().slice(0, 160) : '';
        if (!id || !name) return null;
        return {
          id,
          name,
          category: typeof r.category === 'string' ? r.category.trim().slice(0, 80) : 'عام',
          price: Number.isFinite(Number(r.price)) ? Number(r.price) : 0,
          sku: typeof r.sku === 'string' ? r.sku.trim().slice(0, 100) : '',
        };
      })
      .filter((x): x is CompactMatchInput => x !== null);

    if (sceneProducts.length === 0 || catalogItems.length === 0) {
      res.status(400).json({ error: 'تأكد من وجود منتجات في المشهد ومنتجات مستوردة في الكتالوج.' });
      return;
    }

    const validProductIds = new Set(sceneProducts.map((p) => p.id));
    const validCatalogIds = new Set(catalogItems.map((c) => c.id));

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            text: `Match each scene hotspot product in sceneProducts to the closest real SKU product in catalogItems based on product name, category, function, and approximate price. Only return confident matches (>= 0.55). Skip items that have no genuine match in catalogItems.\n\nsceneProducts:\n${JSON.stringify(sceneProducts)}\n\ncatalogItems:\n${JSON.stringify(catalogItems)}`,
          },
        ],
      },
      config: {
        systemInstruction:
          'You are an e-commerce catalog matching engine for Arabic and English retail stores. Match scene items to merchant catalog items accurately without inventing IDs.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: autoMatchSchema,
      },
    });

    const rawText = (response.text || '{}').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const parsed = JSON.parse(rawText) as { matches?: unknown[] };
    const seenProducts = new Set<string>();

    const matches = (Array.isArray(parsed.matches) ? parsed.matches : [])
      .map((m) => {
        if (!m || typeof m !== 'object') return null;
        const row = m as Record<string, unknown>;
        const productId = typeof row.productId === 'string' ? row.productId.trim() : '';
        const catalogId = typeof row.catalogId === 'string' ? row.catalogId.trim() : '';
        const confidence = Number(row.confidence);
        if (
          !validProductIds.has(productId) ||
          !validCatalogIds.has(catalogId) ||
          seenProducts.has(productId) ||
          !Number.isFinite(confidence) ||
          confidence < 0.55
        ) {
          return null;
        }
        seenProducts.add(productId);
        return {
          productId,
          catalogId,
          confidence: Math.min(1, Math.round(confidence * 100) / 100),
          reason: typeof row.reason === 'string' ? row.reason.trim().slice(0, 120) : 'تطابق ذكي بالوصف والفئة',
        };
      })
      .filter((item): item is { productId: string; catalogId: string; confidence: number; reason: string } => item !== null);

    res.json({ matches });
  } catch (error) {
    const err = error as Error & { status?: number; statusCode?: number };
    console.error('Catalog auto-match failed:', err.message);
    const status = err.status || err.statusCode || 500;
    if (status === 429) {
      res.status(429).json({ error: 'تم تجاوز حد الطلبات المؤقت. حاول مجدداً بعد قليل.' });
      return;
    }
    res.status(500).json({ error: 'تعذر إتمام المطابقة الذكية حالياً.' });
  }
};

