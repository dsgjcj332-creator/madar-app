export const buildWidgetScript = (): string => `(() => {
  if (window.__madarWidgetBootstrapped) return;
  window.__madarWidgetBootstrapped = true;

  const scriptEl = document.currentScript || document.querySelector('script[src*="/widget.js"]');
  const origin = scriptEl ? new URL(scriptEl.src).origin : window.location.origin;

  const sanitizeUrl = (url) => {
    if (!url || typeof url !== 'string') return '';
    try {
      const u = new URL(url, origin);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {}
    return '';
  };

  const escapeHtml = (str) => String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const detectHostTheme = (hostEl) => {
    const explicit = (hostEl.getAttribute('data-theme') || 'auto').toLowerCase();
    if (explicit === 'dark' || explicit === 'light') return explicit;
    let node = hostEl;
    while (node && node.nodeType === 1) {
      try {
        const bg = window.getComputedStyle(node).backgroundColor;
        const m = bg && bg.match(/rgba?\\(\\s*(\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\s*\\)/i);
        if (m) {
          const alpha = m[4] === undefined ? 1 : Number(m[4]);
          if (alpha > 0.15) {
            const lum = (Number(m[1]) * 0.299) + (Number(m[2]) * 0.587) + (Number(m[3]) * 0.114);
            return lum < 135 ? 'dark' : 'light';
          }
        }
      } catch {}
      node = node.parentElement;
    }
    return 'light';
  };

  const detectHostFont = (hostEl) => {
    try {
      const ff = window.getComputedStyle(hostEl).fontFamily;
      if (ff && ff.trim()) return ff;
    } catch {}
    return "'Cairo', system-ui, -apple-system, sans-serif";
  };

  const refreshHostCartUi = (platform, shopifySections, openDrawer) => {
    if (platform === 'shopify') {
      if (shopifySections && typeof shopifySections === 'object') {
        try {
          if (shopifySections['cart-icon-bubble']) {
            const bubble = document.getElementById('cart-icon-bubble');
            if (bubble) {
              const doc = new DOMParser().parseFromString(String(shopifySections['cart-icon-bubble']), 'text/html');
              const incoming = doc.getElementById('cart-icon-bubble') || doc.body.firstElementChild;
              if (incoming) bubble.replaceChildren(...Array.from(incoming.childNodes));
            }
          }
          if (shopifySections['cart-drawer']) {
            const drawerSec = document.getElementById('shopify-section-cart-drawer') || document.querySelector('cart-drawer');
            if (drawerSec) {
              const doc = new DOMParser().parseFromString(String(shopifySections['cart-drawer']), 'text/html');
              const nextDrawer = doc.querySelector('cart-drawer') || doc.body.firstElementChild;
              const currentDrawer = drawerSec.tagName.toLowerCase() === 'cart-drawer' ? drawerSec : drawerSec.querySelector('cart-drawer');
              if (currentDrawer && nextDrawer) {
                currentDrawer.replaceChildren(...Array.from(nextDrawer.childNodes));
                currentDrawer.classList.remove('is-empty');
              }
            }
          }
        } catch {}
      }
      ['cart:refresh', 'cart:updated', 'ajaxProduct:added', 'theme:cart:reload'].forEach((evtName) => {
        try { document.dispatchEvent(new CustomEvent(evtName)); } catch {}
        try { window.dispatchEvent(new CustomEvent(evtName)); } catch {}
      });
      if (openDrawer) {
        try {
          const drawer = document.querySelector('cart-drawer, #CartDrawer');
          if (drawer) {
            if (typeof drawer.open === 'function') drawer.open();
            else {
              drawer.classList.add('active', 'is-open');
              drawer.removeAttribute('hidden');
            }
          }
        } catch {}
      }
    } else if (platform === 'salla') {
      try {
        if (window.salla?.event?.dispatch) window.salla.event.dispatch('cart::updated');
        if (window.salla?.cart?.details) window.salla.cart.details();
      } catch {}
    } else if (platform === 'woocommerce') {
      try {
        if (window.jQuery) {
          window.jQuery(document.body).trigger('wc_fragment_refresh');
          window.jQuery(document.body).trigger('added_to_cart');
        }
        document.body.dispatchEvent(new CustomEvent('wc_fragment_refresh'));
      } catch {}
    }
  };

  const syncWithHostPlatform = async (store, entries, openDrawer) => {
    const withExtId = entries.filter((e) => Boolean(e.product.externalProductId));
    if (withExtId.length === 0) return false;

    if (store.platform === 'shopify') {
      const itemsPayload = withExtId.map(({ product, st, qty }) => {
        const props = {};
        if (st.sizeObj) props['المقاس'] = st.sizeObj.label;
        if (st.colorObj) props['اللون'] = st.colorObj.name;
        return {
          id: Number(product.externalProductId) || product.externalProductId,
          quantity: qty,
          ...(Object.keys(props).length ? { properties: props } : {}),
        };
      });
      try {
        const resp = await fetch('/cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            items: itemsPayload,
            sections: 'cart-drawer,cart-icon-bubble,cart-notification',
            sections_url: window.location.pathname,
          }),
        });
        if (resp.ok) {
          const json = await resp.json().catch(() => null);
          refreshHostCartUi('shopify', json && json.sections ? json.sections : null, openDrawer);
          return true;
        }
      } catch {}
      return false;
    }

    if (store.platform === 'salla' && window.salla && window.salla.cart) {
      try {
        for (const { product, qty } of withExtId) {
          await Promise.resolve(window.salla.cart.addItem({ id: product.externalProductId, quantity: qty }));
        }
        refreshHostCartUi('salla', null, openDrawer);
        return true;
      } catch {}
      return false;
    }

    if (store.platform === 'zid' && window.zid && window.zid.store && window.zid.store.cart) {
      try {
        for (const { product, qty } of withExtId) {
          await Promise.resolve(window.zid.store.cart.addProduct({ product_id: product.externalProductId, quantity: qty }));
        }
        return true;
      } catch {}
      return false;
    }

    if (store.platform === 'woocommerce') {
      const nonceMeta = document.querySelector('meta[name="wc-store-api-nonce"]');
      const nonce = (window.wcSettings && window.wcSettings.storeApiNonce) || (nonceMeta && nonceMeta.getAttribute('content')) || '';
      let addedAny = false;
      for (const { product, qty } of withExtId) {
        try {
          const headers = { 'Content-Type': 'application/json' };
          if (nonce) headers['Nonce'] = nonce;
          const r = await fetch('/wp-json/wc/store/v1/cart/add-item', {
            method: 'POST',
            headers,
            body: JSON.stringify({ id: Number(product.externalProductId) || product.externalProductId, quantity: qty }),
          });
          if (r.ok) {
            addedAny = true;
            continue;
          }
        } catch {}
        try {
          const fd = new FormData();
          fd.append('product_id', String(product.externalProductId));
          fd.append('quantity', String(qty));
          const r2 = await fetch('/?wc-ajax=add_to_cart', { method: 'POST', body: fd });
          if (r2.ok) addedAny = true;
        } catch {}
      }
      if (addedAny) {
        refreshHostCartUi('woocommerce', null, openDrawer);
      }
      return addedAny;
    }

    return false;
  };

  const mountContainer = async (host) => {
    const storeId = host.getAttribute('data-madar-store') || host.getAttribute('data-store');
    if (!storeId || !/^[a-zA-Z0-9_-]+$/.test(storeId)) return;

    const theme = detectHostTheme(host);
    const hostFont = detectHostFont(host);
    const isDark = theme === 'dark';

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<div style="padding:24px;text-align:center;font-family:inherit;color:' + (isDark ? '#94a3b8' : '#71717a') + ';border:1px solid ' + (isDark ? '#272b36' : '#e4e4e7') + ';border-radius:12px;">جاري تحميل المشهد التفاعلي...</div>';

    try {
      const res = await fetch(origin + '/api/v1/public/stores/' + encodeURIComponent(storeId));
      if (!res.ok) throw new Error('Store unavailable');
      const payload = await res.json();
      const store = payload.store;
      const scenes = Array.isArray(payload.scenes) ? payload.scenes : [];
      if (!store || scenes.length === 0) {
        shadow.innerHTML = '<div style="padding:24px;text-align:center;font-family:inherit;color:#71717a;border:1px solid #e4e4e7;border-radius:12px;">لا توجد مشاهد منشورة حالياً.</div>';
        return;
      }

      const attrAccent = host.getAttribute('data-accent') || '';
      const accent = /^#[0-9a-fA-F]{6}$/.test(attrAccent)
        ? attrAccent
        : (/^#[0-9a-fA-F]{6}$/.test(store.accentColor || '') ? store.accentColor : (isDark ? '#ffffff' : '#111111'));
      const btnTextOnAccent = /^#fff/i.test(accent) || /^#f/i.test(accent) ? '#111111' : '#ffffff';

      const attrLayout = host.getAttribute('data-layout');
      const layout = ['masonry', 'grid', 'slider', 'spotlight'].includes(attrLayout)
        ? attrLayout
        : (['masonry', 'grid', 'slider', 'spotlight'].includes(store.displayMode) ? store.displayMode : 'masonry');
      const cols = Math.min(4, Math.max(2, Number(host.getAttribute('data-columns') || 3) || 3));
      const showBreakdown = host.getAttribute('data-breakdown') !== 'false';
      const openDrawer = host.getAttribute('data-open-drawer') !== 'false';
      const radius = Math.min(24, Math.max(0, Number(host.getAttribute('data-radius') || 12) || 12));
      const attrDiscount = host.getAttribute('data-bundle-discount');
      const rawDiscount = attrDiscount !== null ? Number(attrDiscount) : Number(store.bundleDiscountPct || 0);
      const bundleDiscountPct = Number.isFinite(rawDiscount) && rawDiscount > 0 ? Math.min(80, Math.round(rawDiscount)) : 0;

      const trackAnalytics = (evtPayload) => {
        try {
          fetch(origin + '/api/v1/public/analytics/track', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ storeId: store.id, ...evtPayload }),
            keepalive: true,
          }).catch(() => {});
        } catch {}
      };

      let activeSceneIdx = Number(host.getAttribute('data-scene') || 0);
      if (Number.isNaN(activeSceneIdx) || activeSceneIdx < 0 || activeSceneIdx >= scenes.length) activeSceneIdx = 0;
      let activeProductId = null;
      let revealedKey = null;
      let toastMessage = '';
      let toastTimer = null;
      let cartExpanded = false;
      const scrollPositions = {};
      const selectedOpts = {};
      const cart = [];

      if (scenes[activeSceneIdx]) {
        trackAnalytics({
          event: 'scene_view',
          sceneId: scenes[activeSceneIdx].id,
          sceneName: scenes[activeSceneIdx].name,
        });
      }

      const showToast = (msg) => {
        toastMessage = msg;
        if (toastTimer) clearTimeout(toastTimer);
        render();
        toastTimer = setTimeout(() => {
          toastMessage = '';
          render();
        }, 2800);
      };

      const getSelection = (p) => {
        const sizes = Array.isArray(p.sizes) ? p.sizes : [];
        const colors = Array.isArray(p.colors) ? p.colors : [];
        if (!selectedOpts[p.id]) {
          selectedOpts[p.id] = {
            size: sizes[0] ? sizes[0].label : null,
            color: colors[0] ? colors[0].name : null,
            qty: 1,
          };
        }
        return selectedOpts[p.id];
      };

      const resolveProductState = (p) => {
        const sel = getSelection(p);
        const sizes = Array.isArray(p.sizes) ? p.sizes : [];
        const colors = Array.isArray(p.colors) ? p.colors : [];
        const sizeObj = sizes.find((s) => s.label === sel.size) || sizes[0] || null;
        const colorObj = colors.find((c) => c.name === sel.color) || colors[0] || null;
        const price =
          sizeObj && typeof sizeObj.price === 'number'
            ? sizeObj.price
            : colorObj && typeof colorObj.price === 'number'
              ? colorObj.price
              : Number(p.price || 0);
        const sku = (sizeObj && sizeObj.sku) || (colorObj && colorObj.sku) || p.sku || '';
        const compareAt = Number(p.compareAtPrice || 0);
        const discountPct = compareAt > price && price >= 0 ? Math.round(((compareAt - price) / compareAt) * 100) : 0;
        const unitLabel = p.unit ? ((p.unitValue && Number(p.unitValue) !== 1 ? p.unitValue + ' ' : '') + p.unit) : '';
        return { sel, sizes, colors, sizeObj, colorObj, price, sku, compareAt, discountPct, unitLabel };
      };

      const buildEnrichedPayload = (product) => {
        const st = resolveProductState(product);
        const qty = Math.max(1, Number(st.sel.qty || 1));
        return {
          st,
          qty,
          product,
          enriched: {
            ...product,
            price: st.price,
            compareAtPrice: st.compareAt > st.price ? st.compareAt : undefined,
            sku: st.sku,
            quantity: qty,
            selectedSize: st.sizeObj ? st.sizeObj.label : undefined,
            selectedColor: st.colorObj ? { name: st.colorObj.name, hex: st.colorObj.hex } : undefined,
          },
        };
      };

      const renderVariantMarkup = (p, compactMode) => {
        const st = resolveProductState(p);
        let html = '';
        if (st.colors.length > 0) {
          html += '<div class="var-row"><div class="var-lbl">اللون: <strong>' + escapeHtml(st.colorObj ? st.colorObj.name : '') + '</strong></div><div class="swatches">' +
            st.colors.map((c) => {
              const hex = /^#[0-9a-fA-F]{6}$/.test(c.hex || '') ? c.hex : '#111111';
              const active = (st.sel.color || (st.colorObj && st.colorObj.name)) === c.name ? ' active' : '';
              return '<button type="button" class="swatch' + active + '" data-var-pid="' + escapeHtml(p.id) + '" data-var-color="' + escapeHtml(c.name) + '" title="' + escapeHtml(c.name) + '" style="background:' + hex + ';"></button>';
            }).join('') +
            '</div></div>';
        }
        if (st.sizes.length > 0) {
          if (compactMode) {
            html += '<div class="var-row"><div class="var-lbl">المقاس / الحجم:</div><div class="chips">' +
              st.sizes.map((s) => {
                const active = (st.sel.size || (st.sizeObj && st.sizeObj.label)) === s.label ? ' active' : '';
                return '<button type="button" class="chip' + active + '" data-var-pid="' + escapeHtml(p.id) + '" data-var-size="' + escapeHtml(s.label) + '">' + escapeHtml(s.label) + '</button>';
              }).join('') +
              '</div></div>';
          } else {
            html += '<div class="var-row"><select class="bd-select" data-var-select-pid="' + escapeHtml(p.id) + '" aria-label="اختر المقاس أو الحجم">' +
              st.sizes.map((s) => {
                const selected = (st.sel.size || (st.sizeObj && st.sizeObj.label)) === s.label ? ' selected' : '';
                const optLabel = s.label + (typeof s.price === 'number' ? ' — ' + s.price + ' ' + (store.currency || 'EGP') : '');
                return '<option value="' + escapeHtml(s.label) + '"' + selected + '>' + escapeHtml(optLabel) + '</option>';
              }).join('') +
              '</select></div>';
          }
        }
        return html;
      };

      const renderSceneBreakdown = (scene, sceneIdx, sideLayout) => {
        const products = Array.isArray(scene.products) ? scene.products : [];
        if (products.length === 0) return '';
        let inStockCount = 0;
        let bundleTotal = 0;

        const rowsHtml = products.map((p, idx) => {
          const st = resolveProductState(p);
          const isOut = p.stockStatus === 'OUT_OF_STOCK';
          if (!isOut) {
            inStockCount += 1;
            bundleTotal += Number(st.price || 0);
          }
          const subtitle = [p.brand || store.name || p.category, st.unitLabel].filter(Boolean).join(' · ');
          return \`
            <div class="bd-item">
              <div class="bd-item-top">
                <div class="bd-sub"><span class="bd-num">\${idx + 1}</span><span>\${escapeHtml(subtitle)}</span></div>
                <div class="bd-price">
                  \${st.price} <span>\${escapeHtml(store.currency || 'EGP')}</span>
                  \${st.discountPct > 0 ? '<s class="old-price">' + st.compareAt + '</s>' : ''}
                </div>
              </div>
              <div class="bd-title">\${escapeHtml(p.name)}</div>
              \${renderVariantMarkup(p, false)}
              <button type="button" class="bd-add" data-add-pid="\${escapeHtml(p.id)}" \${isOut ? 'disabled' : ''}>
                \${isOut ? 'غير متوفر حالياً' : (p.productUrl && !p.externalProductId ? 'عرض المنتج' : 'أضف للسلة')}
              </button>
            </div>
          \`;
        }).join('');

        const effectivePct = bundleDiscountPct > 0 && inStockCount >= 2 ? bundleDiscountPct : 0;
        const discountedTotal = effectivePct > 0 ? Math.round(bundleTotal * (1 - effectivePct / 100) * 100) / 100 : bundleTotal;
        const bundleSavings = Math.round((bundleTotal - discountedTotal) * 100) / 100;

        return \`
          <div class="bd-panel \${sideLayout ? 'bd-side' : 'bd-wide'}">
            <div class="bd-head">
              <div>
                <div class="bd-head-title">مكونات \${escapeHtml(scene.name)}</div>
                <div class="bd-head-sub">اختر المقاس واللون وأضف قطعة أو المجموعة كاملة</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                \${effectivePct > 0 ? '<span class="disc-badge">خصم الباقة ' + effectivePct + '%</span>' : ''}
                <span class="bd-count">\${products.length} منتجات</span>
              </div>
            </div>
            <div class="bd-list">\${rowsHtml}</div>
            <div class="bd-foot">
              <div>
                <div class="bd-tot-lbl">إجمالي المجموعة (\${inStockCount})</div>
                <div class="bd-tot-val">
                  \${discountedTotal} <span>\${escapeHtml(store.currency || 'EGP')}</span>
                  \${effectivePct > 0 && bundleTotal > discountedTotal ? '<s class="old-price" style="margin-inline-start:6px;">' + bundleTotal + '</s><span style="color:#047857;font-size:11px;font-weight:800;margin-inline-start:6px;">توفير ' + bundleSavings + '</span>' : ''}
                </div>
              </div>
              <button type="button" class="btn-all" data-add-bundle="\${sceneIdx}" \${inStockCount === 0 ? 'disabled' : ''}>
                \${effectivePct > 0 ? 'أضف المجموعة كاملة بخصم ' + effectivePct + '%' : 'أضف المجموعة كاملة للسلة'}
              </button>
            </div>
          </div>
        \`;
      };

      const addSingleProduct = async (product) => {
        if (!product || product.stockStatus === 'OUT_OF_STOCK') return;
        const entry = buildEnrichedPayload(product);
        const parentScene = scenes.find((s) => Array.isArray(s.products) && s.products.some((p) => p.id === product.id)) || scenes[activeSceneIdx];

        trackAnalytics({
          event: 'add_to_cart',
          sceneId: parentScene ? parentScene.id : undefined,
          sceneName: parentScene ? parentScene.name : undefined,
          productId: product.id,
          productName: product.name,
          sku: entry.st.sku,
          revenue: Number(entry.st.price || 0) * entry.qty,
          quantity: entry.qty,
        });

        window.dispatchEvent(new CustomEvent('madar:add-to-cart', {
          detail: { storeId: store.id, platform: store.platform, currency: store.currency, product: entry.enriched }
        }));

        const synced = await syncWithHostPlatform(store, [entry], openDrawer);
        const safeHref = sanitizeUrl(product.productUrl);
        if (!synced && safeHref && !product.externalProductId) {
          window.open(safeHref, '_blank', 'noopener,noreferrer');
          return;
        }

        const lineKey = product.id + '__' + (entry.st.sel.size || '') + '__' + (entry.st.sel.color || '');
        const existing = cart.find((i) => i.lineKey === lineKey);
        if (existing) existing.qty += entry.qty;
        else cart.push({ ...entry.enriched, lineKey, qty: entry.qty });
        showToast('تمت إضافة «' + product.name + '» لسلة المتجر ✓');
      };

      const addBundleToCart = async (scene) => {
        const products = (Array.isArray(scene.products) ? scene.products : []).filter((p) => p.stockStatus !== 'OUT_OF_STOCK');
        if (products.length === 0) return;
        const rawEntries = products.map(buildEnrichedPayload);
        const effectivePct = bundleDiscountPct > 0 && rawEntries.length >= 2 ? bundleDiscountPct : 0;
        const entries = rawEntries.map((e) => {
          const effPrice = effectivePct > 0 ? Math.round(e.st.price * (1 - effectivePct / 100) * 100) / 100 : e.st.price;
          return {
            ...e,
            st: { ...e.st, price: effPrice },
            enriched: {
              ...e.enriched,
              price: effPrice,
              compareAtPrice: effectivePct > 0 ? e.st.price : e.enriched.compareAtPrice,
            },
          };
        });
        const total = rawEntries.reduce((s, e) => s + e.st.price * e.qty, 0);
        const discountedTotal = Math.round(entries.reduce((s, e) => s + e.st.price * e.qty, 0) * 100) / 100;
        const savings = Math.round((total - discountedTotal) * 100) / 100;

        trackAnalytics({
          event: 'bundle_add',
          sceneId: scene.id,
          sceneName: scene.name,
          revenue: discountedTotal,
          quantity: entries.length,
        });

        entries.forEach((e) => {
          window.dispatchEvent(new CustomEvent('madar:add-to-cart', {
            detail: { storeId: store.id, platform: store.platform, currency: store.currency, product: e.enriched }
          }));
        });
        window.dispatchEvent(new CustomEvent('madar:add-bundle', {
          detail: {
            storeId: store.id,
            platform: store.platform,
            currency: store.currency,
            products: entries.map((e) => e.enriched),
            total,
            discountedTotal,
            bundleDiscountPct: effectivePct,
            savings,
          }
        }));

        await syncWithHostPlatform(store, entries, openDrawer);

        entries.forEach((entry) => {
          const lineKey = entry.product.id + '__' + (entry.st.sel.size || '') + '__' + (entry.st.sel.color || '');
          const existing = cart.find((i) => i.lineKey === lineKey);
          if (existing) existing.qty += entry.qty;
          else cart.push({ ...entry.enriched, lineKey, qty: entry.qty });
        });
        showToast('تمت إضافة المجموعة كاملة (' + entries.length + ' منتجات) للسلة ✓');
      };

      const renderLookbookPin = (p) => {
        const isOpen = p.id === activeProductId;
        const isOut = p.stockStatus === 'OUT_OF_STOCK';
        const px = Number(p.x || 50);
        const py = Number(p.y || 50);
        const horiz = px < 30 ? 'left:0;transform:none;' : (px > 70 ? 'right:0;left:auto;transform:none;' : 'left:50%;transform:translateX(-50%);');
        const vert = py < 38 ? 'top:22px;' : 'bottom:22px;';
        const st = isOpen ? resolveProductState(p) : null;

        return \`
          <div class="pin-wrap" style="left:\${px}%;top:\${py}%;z-index:\${isOpen ? 40 : 10};">
            <button type="button" class="lb-pin \${isOpen ? 'open ' : ''}\${isOut ? 'out' : ''}" data-pid="\${escapeHtml(p.id)}" aria-label="\${escapeHtml(p.name)}">
              <span class="pin-ring"><span class="pin-dot"></span></span>
            </button>
            \${isOpen && st ? \`
              <div class="lb-pop" dir="rtl" style="\${horiz}\${vert}">
                <div class="lb-pop-body">
                  \${st.sku ? '<div class="lb-sku">' + escapeHtml(st.sku) + '</div>' : ''}
                  <div class="lb-title">\${escapeHtml(p.name)}</div>
                  <div class="lb-cat">\${escapeHtml(p.category || '')}\${st.unitLabel ? ' · ' + escapeHtml(st.unitLabel) : ''}</div>
                  \${renderVariantMarkup(p, true)}
                  <div class="lb-price">
                    \${st.price} <span>\${escapeHtml(store.currency || 'EGP')}</span>
                    \${st.discountPct > 0 ? '<s class="old-price">' + st.compareAt + '</s><span class="disc-badge">-' + st.discountPct + '%</span>' : ''}
                  </div>
                </div>
                <button type="button" class="lb-act" data-add-pid="\${escapeHtml(p.id)}" \${isOut ? 'disabled' : ''} aria-label="أضف للسلة">
                  \${isOut ? '×' : '+'}
                </button>
              </div>
            \` : ''}
          </div>
        \`;
      };

      const bindInteractiveScrollers = () => {
        shadow.querySelectorAll('[data-scroll-key]').forEach((scroller) => {
          const key = scroller.getAttribute('data-scroll-key');
          const frame = scroller.closest('.tile, .stage');
          const thumb = frame ? frame.querySelector('.pan-thumb') : null;
          const track = frame ? frame.querySelector('.pan-track') : null;

          const updateThumb = () => {
            const maxScroll = scroller.scrollWidth - scroller.clientWidth;
            const overflows = maxScroll > 8;
            if (track) track.style.display = overflows ? 'block' : 'none';
            if (thumb && overflows) {
              const ratio = Math.min(1, Math.max(0.16, scroller.clientWidth / scroller.scrollWidth));
              const progress = Math.min(1, Math.max(0, scroller.scrollLeft / maxScroll));
              thumb.style.width = (ratio * 100) + '%';
              thumb.style.transform = 'translate3d(' + (progress * ((1 - ratio) / ratio) * 100) + '%,0,0)';
            }
          };

          const restoreScroll = () => {
            const maxScroll = scroller.scrollWidth - scroller.clientWidth;
            if (typeof scrollPositions[key] === 'number') {
              scroller.scrollLeft = Math.min(Math.max(0, scrollPositions[key]), Math.max(0, maxScroll));
            } else if (maxScroll > 8) {
              scroller.scrollLeft = maxScroll;
              scrollPositions[key] = scroller.scrollLeft;
            }
            updateThumb();
          };

          const img = scroller.querySelector('img');
          if (img && !img.complete) img.addEventListener('load', restoreScroll, { once: true });
          requestAnimationFrame(restoreScroll);

          scroller.addEventListener('scroll', () => {
            scrollPositions[key] = scroller.scrollLeft;
            updateThumb();
          }, { passive: true });

          let active = false, isMouse = false, startX = 0, startY = 0, startLeft = 0, moved = false, lastSuppressAt = 0;
          scroller.addEventListener('pointerdown', (e) => {
            active = true; isMouse = e.pointerType === 'mouse' && e.button === 0;
            startX = e.clientX; startY = e.clientY; startLeft = scroller.scrollLeft; moved = false;
          });
          scroller.addEventListener('pointermove', (e) => {
            if (!active) return;
            const dx = e.clientX - startX, dy = e.clientY - startY;
            if (!moved && Math.hypot(dx, dy) > 8) {
              moved = true; if (frame) frame.classList.add('panning');
            }
            if (moved && isMouse) scroller.scrollLeft = startLeft - dx;
          });
          const endDrag = () => {
            if (moved) lastSuppressAt = performance.now();
            active = false; moved = false;
            if (frame) frame.classList.remove('panning');
          };
          scroller.addEventListener('pointerup', endDrag);
          scroller.addEventListener('pointercancel', endDrag);
          scroller.addEventListener('pointerleave', endDrag);
          scroller.addEventListener('click', (e) => {
            if (moved || performance.now() - lastSuppressAt < 300) { e.stopPropagation(); e.preventDefault(); }
          }, true);
        });
      };

      const render = () => {
        const totalQty = cart.reduce((s, i) => s + i.qty, 0);
        const totalAmt = cart.reduce((s, i) => s + Number(i.price || 0) * i.qty, 0);
        const allProducts = scenes.flatMap((s) => Array.isArray(s.products) ? s.products : []);
        const selected = allProducts.find((p) => p.id === activeProductId) || null;

        const cBg = isDark ? '#0f1115' : '#ffffff';
        const cSurf = isDark ? '#171a21' : '#f8fafc';
        const cText = isDark ? '#f4f4f5' : '#111111';
        const cMuted = isDark ? '#a1a1aa' : '#64748b';
        const cLine = isDark ? '#272b36' : '#e4e4e7';
        const cStrong = isDark ? '#3f4554' : '#cbd5e1';

        const sharedStyles = \`
          :host { display: block; direction: rtl; font-family: \${hostFont}; --m-bg: \${cBg}; --m-surf: \${cSurf}; --m-text: \${cText}; --m-muted: \${cMuted}; --m-line: \${cLine}; --m-strong: \${cStrong}; --m-accent: \${accent}; --m-on-accent: \${btnTextOnAccent}; --m-rad: \${radius}px; }
          * { box-sizing: border-box; font-family: inherit; }
          .wrap { background: var(--m-bg); color: var(--m-text); position: relative; }
          .scroller { position: relative; width: 100%; overflow-x: auto; overflow-y: hidden; direction: ltr; scrollbar-width: none; -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; user-select: none; }
          .scroller::-webkit-scrollbar { display: none; }
          .canvas { position: relative; display: inline-block; vertical-align: top; }
          .canvas img { display: block; pointer-events: none; user-select: none; }
          .pin-wrap { position: absolute; transform: translate(-50%, -50%); opacity: 0; transition: opacity 200ms ease; pointer-events: none; }
          @media (hover: hover) and (pointer: fine) {
            .tile:hover .pin-wrap, .stage:hover .pin-wrap { opacity: 1; pointer-events: auto; }
          }
          .tile.active .pin-wrap, .stage.active .pin-wrap { opacity: 1; pointer-events: auto; }
          .panning .pin-wrap { pointer-events: none !important; }
          .lb-pin, .pin { width: 40px; height: 40px; padding: 0; border: none; background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center; }
          .pin-ring { width: 28px; height: 28px; border-radius: 999px; border: 2px solid #fff; background: rgba(17, 17, 17, 0.88); display: flex; align-items: center; justify-content: center; box-shadow: 0 3px 10px rgba(0,0,0,0.3); transition: transform 150ms ease; }
          .lb-pin:hover .pin-ring, .lb-pin.open .pin-ring, .pin:hover .pin-ring, .pin.open .pin-ring { transform: scale(1.14); }
          .lb-pin.out .pin-ring, .pin.out .pin-ring { background: rgba(220, 38, 38, 0.92); }
          .pin-dot { width: 8px; height: 8px; border-radius: 999px; background: #fff; }
          .pan-track { display: none; position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); width: 96px; height: 4px; border-radius: 999px; background: rgba(17,17,17,0.45); overflow: hidden; pointer-events: none; z-index: 25; direction: ltr; }
          .pan-thumb { height: 100%; border-radius: 999px; background: #fff; will-change: transform; }
          .var-row { margin-top: 6px; }
          .var-lbl { font-size: 11px; color: var(--m-muted); margin-bottom: 4px; }
          .swatches { display: flex; flex-wrap: wrap; gap: 5px; }
          .swatch { width: 18px; height: 18px; border-radius: 999px; border: 1.5px solid var(--m-strong); cursor: pointer; padding: 0; }
          .swatch.active { outline: 2px solid var(--m-text); outline-offset: 1.5px; }
          .chips { display: flex; flex-wrap: wrap; gap: 4px; }
          .chip { border: 1px solid var(--m-strong); background: var(--m-surf); color: var(--m-text); border-radius: 6px; padding: 2px 7px; font-size: 10px; font-weight: 700; cursor: pointer; }
          .chip.active { background: var(--m-accent); border-color: var(--m-accent); color: var(--m-on-accent); }
          .bd-select { width: 100%; height: 36px; border: 1px solid var(--m-strong); background: var(--m-bg); color: var(--m-text); border-radius: 8px; padding: 0 10px; font-size: 12px; font-weight: 600; cursor: pointer; }
          .old-price { font-size: 11px; color: var(--m-muted); font-weight: 500; }
          .disc-badge { font-size: 10px; font-weight: 800; color: #047857; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 1px 5px; border-radius: 5px; }
          .bd-panel { border: 1px solid var(--m-line); border-radius: var(--m-rad); background: var(--m-bg); overflow: hidden; display: flex; flex-direction: column; }
          .bd-wide { margin-top: 16px; }
          .bd-head { padding: 12px 16px; background: var(--m-surf); border-bottom: 1px solid var(--m-line); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
          .bd-head-title { font-size: 13px; font-weight: 800; color: var(--m-text); }
          .bd-head-sub { font-size: 11px; color: var(--m-muted); }
          .bd-count { font-size: 11px; font-weight: 700; color: var(--m-muted); white-space: nowrap; }
          .bd-list { display: grid; grid-template-columns: repeat(1, minmax(0, 1fr)); }
          .bd-wide .bd-list { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
          .bd-item { padding: 14px 16px; border-bottom: 1px solid var(--m-line); display: flex; flex-direction: column; gap: 8px; }
          .bd-wide .bd-item { border-left: 1px solid var(--m-line); }
          .bd-item-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
          .bd-sub { display: inline-flex; align-items: center; gap: 6px; font-size: 10px; font-weight: 700; color: var(--m-muted); letter-spacing: 0.03em; }
          .bd-num { width: 17px; height: 17px; border-radius: 999px; background: var(--m-surf); border: 1px solid var(--m-line); color: var(--m-text); display: inline-flex; align-items: center; justify-content: center; font-size: 10px; }
          .bd-title { font-size: 13px; font-weight: 700; color: var(--m-text); line-height: 1.35; }
          .bd-price { font-size: 13px; font-weight: 800; color: var(--m-text); font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 5px; }
          .bd-price span { font-size: 11px; font-weight: 600; color: var(--m-muted); }
          .bd-add { width: 100%; height: 36px; border: 1px solid var(--m-text); background: var(--m-bg); color: var(--m-text); border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer; margin-top: 2px; transition: background 150ms ease; }
          .bd-add:hover:not(:disabled) { background: var(--m-surf); }
          .bd-add:disabled { opacity: 0.45; cursor: not-allowed; }
          .bd-foot { padding: 14px 16px; background: var(--m-surf); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
          .bd-tot-lbl { font-size: 10px; font-weight: 700; color: var(--m-muted); }
          .bd-tot-val { font-size: 17px; font-weight: 800; color: var(--m-text); font-variant-numeric: tabular-nums; }
          .bd-tot-val span { font-size: 12px; font-weight: 600; color: var(--m-muted); }
          .btn-all { border: none; border-radius: 9px; padding: 10px 18px; font-size: 12px; font-weight: 800; cursor: pointer; background: var(--m-accent); color: var(--m-on-accent); white-space: nowrap; }
          .btn-all:disabled { opacity: 0.45; cursor: not-allowed; }
          .toast { margin-top: 10px; padding: 10px 14px; background: var(--m-accent); color: var(--m-on-accent); border-radius: 10px; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
          .cartbar { margin-top: 12px; padding: 12px 16px; background: var(--m-surf); border: 1px solid var(--m-line); border-radius: 10px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; }
          .cartbar-toggle { border: 1px solid var(--m-strong); background: var(--m-bg); color: var(--m-text); border-radius: 7px; padding: 4px 10px; font-size: 11px; font-weight: 700; cursor: pointer; }
          .cart-list { margin-top: 8px; border: 1px solid var(--m-line); border-radius: 10px; background: var(--m-bg); padding: 10px 14px; font-size: 12px; display: flex; flex-direction: column; gap: 6px; }
          .cart-row { display: flex; justify-content: space-between; gap: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--m-line); }
          .cart-row:last-child { border-bottom: none; padding-bottom: 0; }
        \`;

        const lookbookStyles = \`
          .masonry { column-count: 1; column-gap: 14px; }
          @media (min-width: 640px) { .masonry { column-count: 2; } }
          @media (min-width: 1024px) { .masonry { column-count: \${cols}; } }
          .grid { display: grid; grid-template-columns: repeat(1, minmax(0, 1fr)); gap: 14px; }
          @media (min-width: 640px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
          @media (min-width: 1024px) { .grid { grid-template-columns: repeat(\${cols}, minmax(0, 1fr)); } }
          .tile { position: relative; background: var(--m-surf); overflow: hidden; border: 1px solid var(--m-line); border-radius: var(--m-rad); }
          .masonry .tile { break-inside: avoid; margin-bottom: 14px; }
          .masonry .scroller .canvas { width: 100%; }
          .masonry .scroller .canvas img { width: 100%; height: auto; }
          @media (max-width: 639px) {
            .masonry .scroller { height: 62vh; min-height: 340px; max-height: 480px; text-align: center; }
            .masonry .scroller .canvas { width: auto; height: 100%; }
            .masonry .scroller .canvas img { width: auto; height: 100%; }
          }
          .grid .tile { aspect-ratio: 4 / 5; background: #111111; }
          .grid .scroller { height: 100%; text-align: center; }
          .grid .scroller .canvas { height: 100%; }
          .grid .scroller .canvas img { height: 100%; width: auto; }
          .slider-bar { display: flex; justify-content: flex-end; gap: 6px; margin-bottom: 10px; }
          .slider-btn { width: 32px; height: 32px; border: 1px solid var(--m-strong); border-radius: 8px; background: var(--m-bg); color: var(--m-text); font-size: 14px; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
          .slider-btn:hover { background: var(--m-surf); }
          .slider { display: flex; gap: 14px; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 8px; }
          .slider .tile { flex: 0 0 min(82vw, 350px); scroll-snap-align: start; aspect-ratio: 4 / 5; background: #111111; }
          .slider .scroller { height: 100%; text-align: center; }
          .slider .scroller .canvas { height: 100%; }
          .slider .scroller .canvas img { height: 100%; width: auto; }
          .lb-pop { position: absolute; width: 248px; background: var(--m-bg); color: var(--m-text); border: 1px solid var(--m-line); border-radius: 12px; box-shadow: 0 18px 38px rgba(0,0,0,0.24); display: flex; align-items: stretch; overflow: hidden; }
          .lb-pop-body { flex: 1; padding: 10px 12px; min-width: 0; text-align: right; }
          .lb-sku { font-size: 10px; font-weight: 800; font-family: monospace; color: var(--m-muted); text-transform: uppercase; letter-spacing: 0.04em; }
          .lb-title { font-size: 12px; font-weight: 700; color: var(--m-text); line-height: 1.35; margin-top: 2px; }
          .lb-cat { font-size: 11px; color: var(--m-muted); margin-top: 2px; }
          .lb-price { font-size: 15px; font-weight: 800; color: var(--m-text); margin-top: 6px; font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 5px; flex-wrap: wrap; }
          .lb-price span { font-size: 11px; font-weight: 700; color: var(--m-muted); }
          .lb-act { width: 42px; border: none; border-right: 1px solid var(--m-line); background: var(--m-surf); color: var(--m-text); font-size: 20px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
          .lb-act:hover:not(:disabled) { background: var(--m-line); }
          .lb-act:disabled { color: var(--m-muted); cursor: not-allowed; }
        \`;

        const cartBarHtml = totalQty > 0 ? \`
          <div class="cartbar">
            <span>السلة المختارة: <strong>\${totalQty}</strong> منتج · الإجمالي: <strong>\${totalAmt} \${escapeHtml(store.currency || 'EGP')}</strong></span>
            <button type="button" class="cartbar-toggle" id="madar-cart-toggle">\${cartExpanded ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}</button>
          </div>
          \${cartExpanded ? '<div class="cart-list">' + cart.map((it) => '<div class="cart-row"><span>' + escapeHtml(it.name) + (it.selectedSize ? ' (' + escapeHtml(it.selectedSize) + ')' : '') + ' ×' + it.qty + '</span><strong>' + (Number(it.price || 0) * it.qty) + ' ' + escapeHtml(store.currency || 'EGP') + '</strong></div>').join('') + '</div>' : ''}
        \` : '';

        if (layout === 'masonry' || layout === 'grid' || layout === 'slider') {
          const activeLookScene = scenes[activeSceneIdx] || scenes[0];
          const containerCls = layout === 'slider' ? 'slider' : (layout === 'masonry' ? 'masonry' : 'grid');
          shadow.innerHTML = \`
            <style>
              \${sharedStyles}
              \${lookbookStyles}
              .head { display: flex; justify-content: space-between; align-items: center; padding: 10px 0 14px; gap: 12px; flex-wrap: wrap; }
              .brand { font-weight: 800; font-size: 16px; }
              .meta { font-size: 12px; color: var(--m-muted); }
            </style>
            <div class="wrap">
              <div class="head">
                <div>
                  <span class="brand">\${escapeHtml(store.name)}</span>
                  <span class="meta"> · \${scenes.length} مشاهد تفاعلية</span>
                </div>
                <div class="meta">انقر على الصورة لإظهار النقاط أو اختر من المكونات أدناه</div>
              </div>
              \${layout === 'slider' && scenes.length > 1 ? '<div class="slider-bar"><button type="button" class="slider-btn" data-slider-dir="1" aria-label="السابق">→</button><button type="button" class="slider-btn" data-slider-dir="-1" aria-label="التالي">←</button></div>' : ''}
              <div class="\${containerCls}" id="madar-gallery-track">
                \${scenes.map((scene, idx) => {
                  const key = 'tile-' + idx;
                  const imgUrl = sanitizeUrl(scene.imageUrl);
                  const prods = Array.isArray(scene.products) ? scene.products : [];
                  const isActive = revealedKey === key || prods.some((p) => p.id === activeProductId);
                  return '<div class="tile ' + (isActive ? 'active' : '') + '" data-frame-key="' + key + '" data-tile-idx="' + idx + '"><div class="scroller" data-scroll-key="' + key + '"><div class="canvas"><img src="' + escapeHtml(imgUrl) + '" alt="' + escapeHtml(scene.name) + '" draggable="false" />' + prods.map(renderLookbookPin).join('') + '</div></div><div class="pan-track"><div class="pan-thumb"></div></div></div>';
                }).join('')}
              </div>
              \${showBreakdown && activeLookScene ? renderSceneBreakdown(activeLookScene, activeSceneIdx, false) : ''}
              \${toastMessage ? '<div class="toast"><span>' + escapeHtml(toastMessage) + '</span></div>' : ''}
              \${cartBarHtml}
            </div>
          \`;
        } else {
          const scene = scenes[activeSceneIdx];
          const key = 'stage-' + activeSceneIdx;
          const imgUrl = sanitizeUrl(scene.imageUrl);
          const products = Array.isArray(scene.products) ? scene.products : [];
          const isActive = revealedKey === key || products.some((p) => p.id === activeProductId);

          shadow.innerHTML = \`
            <style>
              \${sharedStyles}
              .wrap-card { border: 1px solid var(--m-line); border-radius: var(--m-rad); overflow: hidden; background: var(--m-bg); color: var(--m-text); }
              .head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--m-line); background: var(--m-surf); gap: 12px; flex-wrap: wrap; }
              .brand { font-weight: 800; font-size: 15px; }
              .meta { font-size: 12px; color: var(--m-muted); }
              .tabs { display: flex; gap: 6px; padding: 10px 18px; border-bottom: 1px solid var(--m-line); overflow-x: auto; background: var(--m-bg); }
              .tab { border: 1px solid var(--m-strong); background: var(--m-bg); color: var(--m-text); border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
              .tab.active { background: var(--m-accent); border-color: var(--m-accent); color: var(--m-on-accent); }
              .split { display: grid; grid-template-columns: 1fr; }
              @media (min-width: 960px) {
                .split.with-side { grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.9fr); }
              }
              .stage { position: relative; width: 100%; background: #111111; overflow: hidden; display: flex; align-items: center; justify-content: center; }
              .stage .scroller { text-align: center; }
              .stage .canvas { max-height: 580px; }
              .stage .canvas img { max-height: 580px; width: auto; max-width: 100%; height: auto; }
              @media (max-width: 639px) {
                .stage .scroller { height: 64vh; min-height: 340px; max-height: 500px; text-align: left; }
                .stage .canvas { height: 100%; max-height: none; }
                .stage .canvas img { height: 100%; width: auto; max-width: none; max-height: none; }
              }
              .bd-side { border: none; border-radius: 0; border-right: 1px solid var(--m-line); max-height: 580px; }
              .bd-side .bd-list { overflow-y: auto; flex: 1; }
              .card { padding: 16px 18px; border-top: 1px solid var(--m-line); display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; background: var(--m-bg); }
              .title { font-weight: 700; font-size: 15px; margin: 0 0 4px; }
              .desc { font-size: 13px; color: var(--m-muted); margin: 0; }
              .price { font-weight: 800; font-size: 18px; font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 6px; }
              .qty-box { display: inline-flex; align-items: center; border: 1px solid var(--m-strong); border-radius: 8px; overflow: hidden; }
              .qty-btn { border: none; background: var(--m-surf); color: var(--m-text); width: 28px; height: 34px; font-weight: 800; cursor: pointer; }
              .qty-val { min-width: 26px; text-align: center; font-size: 12px; font-weight: 700; }
              .btn { border: none; border-radius: 8px; padding: 10px 18px; font-weight: 700; font-size: 13px; cursor: pointer; background: var(--m-accent); color: var(--m-on-accent); white-space: nowrap; }
              .btn:disabled { opacity: 0.45; cursor: not-allowed; }
            </style>
            <div class="wrap">
              <div class="wrap-card">
                <div class="head">
                  <div>
                    <div class="brand">\${escapeHtml(store.name)}</div>
                    <div class="meta">\${escapeHtml(scene.name)} · \${products.length} منتجات تفاعلية</div>
                  </div>
                  <div class="meta">اسحب يميناً ويساراً لاستكشاف الصورة وانقر لإظهار النقاط</div>
                </div>
                \${scenes.length > 1 ? '<div class="tabs">' + scenes.map((s, idx) => '<button class="tab ' + (idx === activeSceneIdx ? 'active' : '') + '" data-idx="' + idx + '">' + escapeHtml(s.name) + '</button>').join('') + '</div>' : ''}
                <div class="split \${showBreakdown ? 'with-side' : ''}">
                  <div class="stage \${isActive ? 'active' : ''}" data-frame-key="\${key}">
                    <div class="scroller" data-scroll-key="\${key}">
                      <div class="canvas">
                        <img src="\${escapeHtml(imgUrl)}" alt="\${escapeHtml(scene.name)}" draggable="false" />
                        \${products.map((p) => '<div class="pin-wrap" style="left:' + Number(p.x || 50) + '%;top:' + Number(p.y || 50) + '%;z-index:' + (p.id === activeProductId ? 40 : 10) + ';"><button type="button" class="pin ' + (p.id === activeProductId ? 'open ' : '') + (p.stockStatus === 'OUT_OF_STOCK' ? 'out' : '') + '" data-pid="' + escapeHtml(p.id) + '" aria-label="' + escapeHtml(p.name) + '"><span class="pin-ring"><span class="pin-dot"></span></span></button></div>').join('')}
                      </div>
                    </div>
                    <div class="pan-track"><div class="pan-thumb"></div></div>
                  </div>
                  \${showBreakdown ? renderSceneBreakdown(scene, activeSceneIdx, true) : ''}
                </div>
                \${selected ? (() => {
                  const st = resolveProductState(selected);
                  return \`
                    <div class="card">
                      <div style="flex:1;min-width:220px;">
                        <p class="title">\${escapeHtml(selected.name)}</p>
                        <p class="desc">\${escapeHtml(selected.description || selected.category || '')}\${st.unitLabel ? ' · ' + escapeHtml(st.unitLabel) : ''}\${st.sku ? ' · SKU: ' + escapeHtml(st.sku) : ''}</p>
                        \${renderVariantMarkup(selected, true)}
                      </div>
                      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                        <span class="price">\${st.price} <span style="font-size:12px;color:var(--m-muted);">\${escapeHtml(store.currency || 'EGP')}</span></span>
                        \${selected.stockStatus !== 'OUT_OF_STOCK' ? '<div class="qty-box"><button type="button" class="qty-btn" data-qty-pid="' + escapeHtml(selected.id) + '" data-qty-delta="-1">−</button><span class="qty-val">' + st.sel.qty + '</span><button type="button" class="qty-btn" data-qty-pid="' + escapeHtml(selected.id) + '" data-qty-delta="1">+</button></div>' : ''}
                        <button class="btn" id="madar-add-btn" \${selected.stockStatus === 'OUT_OF_STOCK' ? 'disabled' : ''}>
                          \${selected.stockStatus === 'OUT_OF_STOCK' ? 'غير متوفر' : (selected.productUrl && !selected.externalProductId ? 'عرض المنتج' : 'أضف للسلة')}
                        </button>
                      </div>
                    </div>
                  \`;
                })() : ''}
              </div>
              \${toastMessage ? '<div class="toast"><span>' + escapeHtml(toastMessage) + '</span></div>' : ''}
              \${cartBarHtml}
            </div>
          \`;
        }

        bindInteractiveScrollers();

        shadow.querySelectorAll('.tab').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeSceneIdx = Number(btn.getAttribute('data-idx') || 0);
            activeProductId = null;
            revealedKey = null;
            if (scenes[activeSceneIdx]) {
              trackAnalytics({
                event: 'scene_view',
                sceneId: scenes[activeSceneIdx].id,
                sceneName: scenes[activeSceneIdx].name,
              });
            }
            render();
          });
        });
        shadow.querySelectorAll('[data-slider-dir]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const track = shadow.getElementById('madar-gallery-track');
            if (!track) return;
            const dir = Number(btn.getAttribute('data-slider-dir') || 1);
            const step = Math.max(260, Math.round(track.clientWidth * 0.72));
            track.scrollBy({ left: dir * step, behavior: 'smooth' });
          });
        });
        shadow.querySelectorAll('[data-frame-key]').forEach((frame) => {
          frame.addEventListener('click', (e) => {
            if (e.target.closest('.pin-wrap') || e.target.closest('.lb-pop')) return;
            const tileIdx = frame.getAttribute('data-tile-idx');
            if (tileIdx !== null) activeSceneIdx = Number(tileIdx) || 0;
            const fKey = frame.getAttribute('data-frame-key');
            revealedKey = revealedKey === fKey ? null : fKey;
            if (revealedKey !== fKey) activeProductId = null;
            render();
          });
        });
        shadow.querySelectorAll('.pin, .lb-pin').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const frame = btn.closest('[data-frame-key]');
            if (frame) {
              revealedKey = frame.getAttribute('data-frame-key');
              const tileIdx = frame.getAttribute('data-tile-idx');
              if (tileIdx !== null) activeSceneIdx = Number(tileIdx) || 0;
            }
            const pid = btn.getAttribute('data-pid');
            const opening = activeProductId !== pid;
            activeProductId = opening ? pid : null;
            if (opening) {
              const prod = allProducts.find((p) => p.id === pid);
              const sc = scenes[activeSceneIdx];
              if (prod) {
                trackAnalytics({
                  event: 'pin_click',
                  sceneId: sc ? sc.id : undefined,
                  sceneName: sc ? sc.name : undefined,
                  productId: prod.id,
                  productName: prod.name,
                  sku: prod.sku,
                });
              }
            }
            render();
          });
        });
        shadow.querySelectorAll('[data-add-pid]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pid = btn.getAttribute('data-add-pid');
            const prod = allProducts.find((p) => p.id === pid);
            if (prod) void addSingleProduct(prod);
          });
        });
        shadow.querySelectorAll('[data-add-bundle]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = Number(btn.getAttribute('data-add-bundle') || 0);
            const targetScene = scenes[idx];
            if (targetScene) void addBundleToCart(targetScene);
          });
        });
        shadow.querySelectorAll('[data-var-select-pid]').forEach((selEl) => {
          selEl.addEventListener('change', (e) => {
            const pid = selEl.getAttribute('data-var-select-pid');
            const prod = allProducts.find((p) => p.id === pid);
            if (prod) {
              getSelection(prod).size = e.target.value;
              render();
            }
          });
        });
        shadow.querySelectorAll('[data-var-size]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pid = btn.getAttribute('data-var-pid');
            const size = btn.getAttribute('data-var-size');
            const prod = allProducts.find((p) => p.id === pid);
            if (prod && size) {
              getSelection(prod).size = size;
              render();
            }
          });
        });
        shadow.querySelectorAll('[data-var-color]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pid = btn.getAttribute('data-var-pid');
            const color = btn.getAttribute('data-var-color');
            const prod = allProducts.find((p) => p.id === pid);
            if (prod && color) {
              getSelection(prod).color = color;
              render();
            }
          });
        });
        shadow.querySelectorAll('[data-qty-delta]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pid = btn.getAttribute('data-qty-pid');
            const delta = Number(btn.getAttribute('data-qty-delta') || 0);
            const prod = allProducts.find((p) => p.id === pid);
            if (prod) {
              const sel = getSelection(prod);
              sel.qty = Math.min(99, Math.max(1, Number(sel.qty || 1) + delta));
              render();
            }
          });
        });
        const cartToggle = shadow.getElementById('madar-cart-toggle');
        if (cartToggle) {
          cartToggle.addEventListener('click', () => {
            cartExpanded = !cartExpanded;
            render();
          });
        }
        const addBtn = shadow.getElementById('madar-add-btn');
        if (addBtn && selected) {
          addBtn.addEventListener('click', () => void addSingleProduct(selected));
        }
      };

      render();
    } catch {
      shadow.innerHTML = '<div style="padding:20px;text-align:center;font-family:inherit;color:#991b1b;background:#fef2f2;border:1px solid #fecaca;border-radius:12px;">تعذر تحميل المشهد التفاعلي. تأكد من أن المتجر منشور.</div>';
    }
  };

  const scan = () => {
    document.querySelectorAll('[data-madar-store], [data-store]').forEach(mountContainer);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scan);
  } else {
    scan();
  }
})();`;
