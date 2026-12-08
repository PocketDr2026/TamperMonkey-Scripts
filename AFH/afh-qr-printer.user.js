
// ==UserScript==
// @name         AFH - Available Dogs Sign PDF Generator
// @namespace    https://aforeverhome.org/
// @version      1.3.5
// @description  Printable AFH dog signs with seasonal illustrations
// @author       Hunter Mihalick (PocketDr2026), Leslie Bloxam
// @homepageURL  https://github.com/PocketDr2026/TamperMonkey-Scripts
// @supportURL   https://github.com/PocketDr2026/TamperMonkey-Scripts/issues
// @updateURL    https://raw.githubusercontent.com/PocketDr2026/TamperMonkey-Scripts/main/AFH/afh-qr-printer.user.js
// @downloadURL  https://raw.githubusercontent.com/PocketDr2026/TamperMonkey-Scripts/main/AFH/afh-qr-printer.user.js
// @match        https://aforeverhome.org/available-dogs*
// @match        https://www.aforeverhome.org/available-dogs*
// @require      https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js
// @require      https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/dist/qrcode.js
// @grant        GM_xmlhttpRequest
// @connect      afh-application.vercel.app
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const VERSION = '1.3.5';
    const BASE = 'https://aforeverhome.org';
    const GALLERY = BASE + '/available-dogs/';
    const LOGO_URL =
        'https://afh-application.vercel.app/afh-logo.png';

    const THEMES = {
        classic: {
            label: 'Classic',
            accent: '#777777'
        },
        halloween: {
            label: 'Halloween',
            accent: '#ed510d'
        },
        thanksgiving: {
            label: 'Thanksgiving',
            accent: '#b3521a'
        },
        christmas: {
            label: 'Christmas',
            accent: '#17683c'
        }
    };

    // ==================================================
    // TOOLBAR
    // ==================================================

    if (document.getElementById('afh-dog-sign-toolbar')) {
        return;
    }

    const toolbar = document.createElement('div');
    toolbar.id = 'afh-dog-sign-toolbar';

    Object.assign(toolbar.style, {
        position: 'fixed',
        top: '20px',
        right: '20px',
        zIndex: '999999',
        display: 'flex',
        gap: '8px',
        padding: '10px',
        alignItems: 'center',
        background: '#ffffff',
        border: '1px solid #cccccc',
        borderRadius: '10px',
        boxShadow: '0 4px 14px rgba(0,0,0,.3)',
        fontFamily: 'Arial,sans-serif'
    });

    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Seasonal template');

    [
        ['classic', '🐾 Classic'],
        ['halloween', '🎃 Halloween'],
        ['thanksgiving', '🦃 Thanksgiving'],
        ['christmas', '🎄 Christmas']
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
    });

    Object.assign(select.style, {
        padding: '11px',
        fontSize: '15px',
        borderRadius: '6px',
        background: '#ffffff',
        color: '#111111'
    });

    const button = document.createElement('button');
    button.textContent = '🐾 Create Dog Sign PDF';

    Object.assign(button.style, {
        padding: '12px 16px',
        background: '#17365d',
        color: '#ffffff',
        border: 'none',
        borderRadius: '7px',
        fontSize: '15px',
        fontWeight: 'bold',
        cursor: 'pointer'
    });

    toolbar.append(select, button);
    document.body.appendChild(toolbar);

    button.addEventListener('click', generate);

    function status(message, busy = true) {
        button.textContent = message;
        button.disabled = busy;
        select.disabled = busy;
        button.style.opacity = busy ? '0.8' : '1';
    }

    function reset() {
        status('🐾 Create Dog Sign PDF', false);
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // ==================================================
    // MAIN
    // ==================================================

    async function generate() {
        try {
            if (
                typeof PDFLib === 'undefined' ||
                typeof qrcode === 'undefined'
            ) {
                throw new Error(
                    'PDF or QR library did not load. Refresh.'
                );
            }

            const theme = select.value;

            status('Finding available dogs...');
            const ids = await collectDogIds();

            if (!ids.length) {
                throw new Error('No available dogs found.');
            }

            const dogs = [];

            for (let i = 0; i < ids.length; i++) {
                status(
                    `Reading dog ${i + 1} of ${ids.length}...`
                );

                try {
                    dogs.push(await getDog(ids[i]));
                } catch (error) {
                    console.error(
                        '[AFH] Dog lookup failed:',
                        ids[i],
                        error
                    );
                }

                await sleep(150);
            }

            if (!dogs.length) {
                throw new Error(
                    'No dog profiles could be loaded.'
                );
            }

            dogs.sort((a, b) =>
                a.name.localeCompare(b.name)
            );

            status('Loading AFH logo...');
            const logoBytes = await loadLogo();

            status('Building PDF...');
            const bytes = await buildPdf(
                dogs,
                theme,
                logoBytes
            );

            const now = new Date();

            const date = [
                now.getFullYear(),
                String(now.getMonth() + 1).padStart(2, '0'),
                String(now.getDate()).padStart(2, '0')
            ].join('-');

            downloadPdf(
                bytes,
                `AFH-Dog-Signs-${theme}-${date}.pdf`
            );

            status(`✓ Created ${dogs.length} signs!`);
            setTimeout(reset, 4000);

        } catch (error) {
            console.error('[AFH] Generator error:', error);

            alert(
                'AFH Dog Sign Generator\n\n' +
                (error.message || String(error))
            );

            reset();
        }
    }

    // ==================================================
    // AVAILABLE DOG LOOKUP
    // ==================================================

    async function collectDogIds() {
        const seen = new Set();

        for (let page = 1; page <= 100; page++) {
            status(`Checking gallery page ${page}...`);

            const url = new URL(GALLERY);

            url.searchParams.set('per_page', '9');
            url.searchParams.set('sort', 'name');
            url.searchParams.set('sort_dir', 'asc');
            url.searchParams.set('page_num', String(page));

            const response = await fetch(url, {
                credentials: 'same-origin',
                cache: 'no-store'
            });

            if (!response.ok) {
                throw new Error(
                    `Gallery HTTP ${response.status}`
                );
            }

            const doc = new DOMParser().parseFromString(
                await response.text(),
                'text/html'
            );

            const ids = new Set();

            doc.querySelectorAll('a[href]').forEach(link => {
                const href = link.getAttribute('href');

                if (!href || !href.includes('afh-single')) {
                    return;
                }

                try {
                    const id = new URL(
                        href,
                        BASE
                    ).searchParams.get('id');

                    if (id && /^\d+$/.test(id)) {
                        ids.add(id);
                    }
                } catch (_) {
                    // Ignore invalid links.
                }
            });

            if (!ids.size) break;

            let added = 0;

            for (const id of ids) {
                if (!seen.has(id)) {
                    seen.add(id);
                    added++;
                }
            }

            if (!added) break;

            await sleep(150);
        }

        return [...seen];
    }

    async function getDog(id) {
        const url =
            `${BASE}/afh-single-dog/?id=${encodeURIComponent(id)}`;

        const response = await fetch(url, {
            credentials: 'same-origin',
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error(
                `Dog ${id}: HTTP ${response.status}`
            );
        }

        const doc = new DOMParser().parseFromString(
            await response.text(),
            'text/html'
        );

        const name = (
            doc.querySelector('h1')?.textContent ||
            `AFH Dog ${id}`
        ).replace(/\s+/g, ' ').trim();

        const body = doc.body.cloneNode(true);

        body.querySelectorAll(
            'script,style,noscript'
        ).forEach(node => node.remove());

        body.querySelectorAll(
            'br,p,div,li,h1,h2,h3,tr'
        ).forEach(node => {
            node.insertAdjacentText('beforebegin', '\n');
        });

        const lines = body.textContent
            .split('\n')
            .map(s => s.replace(/\s+/g, ' ').trim())
            .filter(Boolean);

        const text = lines.join('\n');

        let sex = 'sex unavailable';
        let dob = 'date unavailable';
        let breed = 'Breed information unavailable';
        let detailsIndex = -1;

        for (let i = 0; i < lines.length; i++) {
            const match = lines[i].match(
                /\b(Male|Female)\b(?:\s*\([^)]*\))?.*?Date of Birth:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i
            );

            if (match) {
                sex = match[1].toLowerCase();
                dob = normalizeDate(match[2]);
                detailsIndex = i;
                break;
            }
        }

        if (sex === 'sex unavailable') {
            const match = text.match(/\b(Male|Female)\b/i);
            if (match) sex = match[1].toLowerCase();
        }

        if (dob === 'date unavailable') {
            const match = text.match(
                /Date of Birth:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i
            );

            if (match) dob = normalizeDate(match[1]);
        }

        if (detailsIndex >= 0) {
            for (
                let i = detailsIndex + 1;
                i < lines.length;
                i++
            ) {
                const candidate = lines[i];

                if (
                    candidate === name ||
                    /^Meet /i.test(candidate) ||
                    /^Request Info/i.test(candidate)
                ) {
                    continue;
                }

                breed = candidate;
                break;
            }
        }

        return {
            id,
            name,
            breed,
            sex,
            dob,
            url
        };
    }

    function normalizeDate(value) {
        const p = value.split('/');

        return p.length === 3
            ? `${Number(p[0])}/${Number(p[1])}/${p[2]}`
            : value;
    }

    // ==================================================
    // OFFICIAL AFH LOGO
    // ==================================================

    function loadLogo() {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: LOGO_URL,
                responseType: 'arraybuffer',

                onload: response => {
                    const bytes = response.response
                        ? new Uint8Array(response.response)
                        : new Uint8Array();

                    const isPng =
                        bytes.length >= 8 &&
                        bytes[0] === 137 &&
                        bytes[1] === 80 &&
                        bytes[2] === 78 &&
                        bytes[3] === 71;

                    if (response.status === 200 && isPng) {
                        resolve(bytes);
                    } else {
                        reject(new Error(
                            'Official AFH PNG logo could not ' +
                            'be loaded from its configured URL.'
                        ));
                    }
                },

                onerror: () => reject(
                    new Error(
                        'Could not download the official AFH logo.'
                    )
                )
            });
        });
    }

    // ==================================================
    // CANVAS ARTWORK
    //
    // IMPORTANT FIX:
    // Draw illustrations on a browser canvas, then
    // embed the resulting PNG in the PDF.
    //
    // No PDF SVG paths are used for holiday artwork.
    // ==================================================

    function makeArtwork(type, variant = 0) {
        const canvas = document.createElement('canvas');

        canvas.width = 160;
        canvas.height = 160;

        const ctx = canvas.getContext('2d');

        if (!ctx) {
            throw new Error('Canvas is unavailable.');
        }

        ctx.translate(80, 80);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        function ellipse(x, y, rx, ry, fill) {
            ctx.beginPath();
            ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
            ctx.fillStyle = fill;
            ctx.fill();
        }

        function circle(x, y, r, fill) {
            ellipse(x, y, r, r, fill);
        }

        function polygon(points, fill) {
            ctx.beginPath();
            ctx.moveTo(points[0][0], points[0][1]);

            for (let i = 1; i < points.length; i++) {
                ctx.lineTo(points[i][0], points[i][1]);
            }

            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
        }

        function stroke(points, color, width = 3) {
            ctx.beginPath();
            ctx.moveTo(points[0][0], points[0][1]);

            for (let i = 1; i < points.length; i++) {
                ctx.lineTo(points[i][0], points[i][1]);
            }

            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.stroke();
        }

        // ----------------------------------------------
        // HALLOWEEN PAW
        // ----------------------------------------------

        if (type === 'halloweenPaw') {
            const ink = variant % 2
                ? '#151515'
                : '#e96816';

            ellipse(0, 19, 27, 23, ink);

            ellipse(-34, -14, 12, 16, ink);
            ellipse(-12, -31, 12, 17, ink);
            ellipse(15, -31, 12, 17, ink);
            ellipse(36, -13, 12, 16, ink);
        }

        // ----------------------------------------------
        // JACK-O'-LANTERN
        // ----------------------------------------------

        if (type === 'pumpkin') {
            // Green stem.
            stroke(
                [[0, -45], [6, -68]],
                '#286c2d',
                9
            );

            // Pumpkin lobes.
            ellipse(-25, 2, 30, 45, '#d84c08');
            ellipse(25, 2, 30, 45, '#d84c08');
            ellipse(0, 2, 36, 47, '#f47b15');

            // Eyes.
            polygon([
                [-28, -10],
                [-7, -10],
                [-17, -28]
            ], '#171717');

            polygon([
                [7, -10],
                [28, -10],
                [17, -28]
            ], '#171717');

            // Nose.
            polygon([
                [-7, 8],
                [7, 8],
                [0, -4]
            ], '#171717');

            // Smiling mouth.
            ctx.beginPath();
            ctx.moveTo(-30, 14);
            ctx.quadraticCurveTo(0, 55, 30, 14);
            ctx.lineTo(20, 19);
            ctx.lineTo(13, 16);
            ctx.lineTo(7, 26);
            ctx.lineTo(-6, 26);
            ctx.lineTo(-12, 16);
            ctx.lineTo(-20, 19);
            ctx.closePath();
            ctx.fillStyle = '#171717';
            ctx.fill();
        }

        // ----------------------------------------------
        // THANKSGIVING TURKEY
        // ----------------------------------------------

        if (type === 'turkey') {
            const featherColors = [
                '#c23b20',
                '#e56a17',
                '#e9a32a',
                '#b8431d',
                '#e9a32a',
                '#e56a17',
                '#c23b20'
            ];

            for (let i = 0; i < 7; i++) {
                const angle = -Math.PI + i * Math.PI / 6;

                const x = Math.cos(angle) * 39;
                const y = Math.sin(angle) * 39 + 2;

                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(angle + Math.PI / 2);
                ellipse(0, 0, 17, 31, featherColors[i]);
                ctx.restore();
            }

            // Body and wings.
            ellipse(0, 21, 30, 39, '#8a4b2b');
            ellipse(-22, 21, 12, 21, '#ad693b');
            ellipse(22, 21, 12, 21, '#ad693b');

            // Head.
            circle(0, -18, 23, '#99532f');

            // Eyes.
            circle(-9, -23, 6, '#ffffff');
            circle(9, -23, 6, '#ffffff');
            circle(-8, -23, 3, '#171717');
            circle(10, -23, 3, '#171717');

            // Beak.
            polygon([
                [-10, -10],
                [10, -10],
                [0, 2]
            ], '#f0b32d');

            // Red wattle.
            ellipse(9, 4, 5, 10, '#c62b26');

            // Feet.
            stroke(
                [[-12, 54], [-12, 68]],
                '#df871e',
                4
            );

            stroke(
                [[12, 54], [12, 68]],
                '#df871e',
                4
            );

            stroke(
                [[-21, 68], [-12, 65], [-4, 68]],
                '#df871e',
                3
            );

            stroke(
                [[4, 68], [12, 65], [21, 68]],
                '#df871e',
                3
            );
        }

        // ----------------------------------------------
        // AUTUMN LEAF
        // ----------------------------------------------

        if (type === 'leaf') {
            const ink = variant % 2
                ? '#c44723'
                : '#e58b1e';

            polygon([
                [0, -57],
                [12, -34],
                [31, -42],
                [27, -17],
                [51, -9],
                [31, 8],
                [41, 31],
                [12, 25],
                [0, 52],
                [-12, 25],
                [-41, 31],
                [-31, 8],
                [-51, -9],
                [-27, -17],
                [-31, -42],
                [-12, -34]
            ], ink);

            stroke(
                [[0, -43], [0, 62]],
                '#98511d',
                3
            );

            stroke(
                [[0, 0], [-23, -15]],
                '#98511d',
                2
            );

            stroke(
                [[0, 13], [23, -8]],
                '#98511d',
                2
            );
        }

        // ----------------------------------------------
        // CHRISTMAS TREE
        // ----------------------------------------------

        if (type === 'tree') {
            // Trunk.
            ctx.fillStyle = '#80502e';
            ctx.fillRect(-9, 38, 18, 23);

            // Three layers.
            polygon([
                [0, -57],
                [-30, -11],
                [30, -11]
            ], '#14713c');

            polygon([
                [0, -37],
                [-42, 18],
                [42, 18]
            ], '#168044');

            polygon([
                [0, -14],
                [-53, 44],
                [53, 44]
            ], '#126536');

            // Ornaments.
            [
                [-16, -4, '#d6262e'],
                [17, 1, '#e9b52c'],
                [-27, 24, '#e9b52c'],
                [4, 24, '#d6262e'],
                [29, 28, '#d6262e'],
                [-9, 41, '#d6262e']
            ].forEach(([x, y, ink]) => {
                circle(x, y, 5, ink);
            });

            // Star.
            const points = [];

            for (let i = 0; i < 10; i++) {
                const angle =
                    -Math.PI / 2 + i * Math.PI / 5;

                const radius = i % 2 ? 9 : 19;

                points.push([
                    Math.cos(angle) * radius,
                    -58 + Math.sin(angle) * radius
                ]);
            }

            polygon(points, '#e6b12b');
        }

        // ----------------------------------------------
        // WRAPPED CHRISTMAS PRESENT
        // ----------------------------------------------

        if (type === 'gift') {
            // Green gift box.
            ctx.fillStyle = '#168344';
            ctx.fillRect(-42, -8, 84, 63);

            // Lid.
            ctx.fillStyle = '#106b36';
            ctx.fillRect(-48, -19, 96, 18);

            // Red ribbon.
            ctx.fillStyle = '#d52a32';
            ctx.fillRect(-8, -19, 16, 74);

            // Horizontal ribbon.
            ctx.fillRect(-42, 13, 84, 10);

            // Bow loops.
            ctx.save();
            ctx.translate(-15, -31);
            ctx.rotate(-0.35);
            ellipse(0, 0, 18, 11, '#d52a32');
            ctx.restore();

            ctx.save();
            ctx.translate(15, -31);
            ctx.rotate(0.35);
            ellipse(0, 0, 18, 11, '#d52a32');
            ctx.restore();

            circle(0, -24, 8, '#b91e29');

            // Small gold dots.
            circle(-28, 39, 3, '#e9bc43');
            circle(28, 39, 3, '#e9bc43');
        }

        // Return a PNG, not an SVG.
        return canvas.toDataURL('image/png');
    }

    // ==================================================
    // EMBED ARTWORK INTO PDF
    // ==================================================

    async function createArtworkImages(pdf, theme) {
        let types;

        if (theme === 'classic') {
            // Classic paws are drawn as PDF vector
            // outlines (see drawClassicPaws).
            types = [];
        } else if (theme === 'halloween') {
            types = ['pumpkin', 'halloweenPaw'];
        } else if (theme === 'thanksgiving') {
            types = ['turkey', 'leaf'];
        } else {
            types = ['tree', 'gift'];
        }

        const images = {};

        for (const type of types) {
            images[type] = [
                await pdf.embedPng(makeArtwork(type, 0)),
                await pdf.embedPng(makeArtwork(type, 1))
            ];
        }

        return images;
    }

    function drawArtwork(
        page,
        image,
        x,
        y,
        size
    ) {
        page.drawImage(image, {
            x: x - size / 2,
            y: y - size / 2,
            width: size,
            height: size
        });
    }

    // ==================================================
    // CLASSIC PAWS - HOLLOW VECTOR OUTLINES
    //
    // Thin black outlines with unfilled interiors to
    // save printer ink. Two paws on the left (above
    // the QR code) and three on the right, each set
    // evenly spaced along its side.
    // ==================================================

    // Size 160 draws a paw about 95 x 91pt. Paws start
    // at the max size, hugging the border, and shrink
    // together (per sign) only when a long name or
    // breed would bring text within the content gap.
    const CLASSIC_PAW_MAX_SIZE = 160;
    const CLASSIC_PAW_MIN_SIZE = 80;
    const CLASSIC_PAW_LINE = 1.25;
    const CLASSIC_PAW_BORDER_GAP = 8;
    const CLASSIC_PAW_CONTENT_GAP = 12;

    // Paw shapes on a 160 x 160 design grid centered
    // on 0,0 (y grows downward): [x, y, rx, ry].
    const CLASSIC_PAW_SHAPES = [
        [0, 19, 27, 23],
        [-34, -14, 12, 16],
        [-12, -31, 12, 17],
        [15, -31, 12, 17],
        [36, -13, 12, 16]
    ];

    // Outline extents on the design grid.
    const CLASSIC_PAW_EXTENT = {
        left: Math.min(...CLASSIC_PAW_SHAPES.map(s => s[0] - s[2])),
        right: Math.max(...CLASSIC_PAW_SHAPES.map(s => s[0] + s[2])),
        top: Math.min(...CLASSIC_PAW_SHAPES.map(s => s[1] - s[3])),
        bottom: Math.max(...CLASSIC_PAW_SHAPES.map(s => s[1] + s[3]))
    };

    // Vertical slot centers: 2 evenly spaced above the
    // QR code on the left, 3 along the full right side.
    function classicPawSlots(W, H) {
        function spread(bottom, top, count) {
            const step = (top - bottom) / count;

            return Array.from(
                { length: count },
                (_, i) => top - step * (i + 0.5)
            );
        }

        const border = 13;

        // QR white box top = 57 + 112 + 4 = 173.
        const qrTop = 175;

        return {
            left: spread(qrTop, H - border, 2),
            right: spread(border, H - border, 3)
        };
    }

    // Paw outline boxes (PDF coordinates) at `size`:
    // outer edge held BORDER_GAP inside the border,
    // vertically centered on each slot.
    function classicPawLayout(W, H, size) {
        const s = size / 160;
        const half = CLASSIC_PAW_LINE / 2;
        const inner = 13 + 0.75 + CLASSIC_PAW_BORDER_GAP;
        const e = CLASSIC_PAW_EXTENT;
        const slots = classicPawSlots(W, H);
        const paws = [];

        function add(cx, slotY) {
            // design y grows down; PDF y grows up
            const cy = slotY + ((e.top + e.bottom) / 2) * s;

            paws.push({
                cx,
                cy,
                x0: cx + e.left * s - half,
                x1: cx + e.right * s + half,
                y0: cy - e.bottom * s - half,
                y1: cy - e.top * s + half
            });
        }

        for (const y of slots.left) {
            add(inner - e.left * s + half, y);
        }

        for (const y of slots.right) {
            add(W - inner - e.right * s - half, y);
        }

        return paws;
    }

    // Largest size (max -> min) whose five paws all
    // keep CONTENT_GAP from every obstacle box.
    function classicPawSize(W, H, obstacles) {
        const gap = CLASSIC_PAW_CONTENT_GAP;

        for (
            let size = CLASSIC_PAW_MAX_SIZE;
            size > CLASSIC_PAW_MIN_SIZE;
            size -= 2
        ) {
            const clear = classicPawLayout(W, H, size).every(
                p => obstacles.every(o =>
                    p.x1 + gap <= o.x0 ||
                    o.x1 + gap <= p.x0 ||
                    p.y1 + gap <= o.y0 ||
                    o.y1 + gap <= p.y0
                )
            );

            if (clear) return size;
        }

        return CLASSIC_PAW_MIN_SIZE;
    }

    function drawClassicPaw(page, cx, cy, size) {
        const scale = size / 160;
        const ink = PDFLib.rgb(0, 0, 0);

        for (const [x, y, rx, ry] of CLASSIC_PAW_SHAPES) {
            // No `color` option: outline only, no fill.
            page.drawEllipse({
                x: cx + x * scale,
                y: cy - y * scale,
                xScale: rx * scale,
                yScale: ry * scale,
                borderColor: ink,
                borderWidth: CLASSIC_PAW_LINE
            });
        }
    }

    // Drawn after the sign content so the paws can be
    // sized around the actual text, QR code and logo.
    function drawClassicPaws(page, W, H, obstacles) {
        const size = classicPawSize(W, H, obstacles);

        for (const p of classicPawLayout(W, H, size)) {
            drawClassicPaw(page, p.cx, p.cy, size);
        }

        return size;
    }

    function decorate(
        page,
        theme,
        W,
        H,
        artwork
    ) {
        page.drawRectangle({
            x: 13,
            y: 13,
            width: W - 26,
            height: H - 26,
            borderColor: hex(THEMES[theme].accent),
            borderWidth: 1.5
        });

        // Classic paws are drawn by buildPdf after the
        // sign content (see drawClassicPaws).
        if (theme === 'classic') {
            return;
        }

        // Deliberately small and ink-friendly.
        // Left bottom remains clear for QR code.
        const left = [
            [56, 548],
            [83, 465],
            [56, 380],
            [83, 295]
        ];

        const right = [
            [W - 56, 548],
            [W - 83, 465],
            [W - 56, 380],
            [W - 83, 295],
            [W - 56, 210],
            [W - 83, 112]
        ];

        for (const side of [left, right]) {
            side.forEach(([x, y], index) => {
                let type;

                if (theme === 'halloween') {
                    type = index % 2
                        ? 'halloweenPaw'
                        : 'pumpkin';
                } else if (theme === 'thanksgiving') {
                    type = index % 2
                        ? 'leaf'
                        : 'turkey';
                } else {
                    type = index % 2
                        ? 'gift'
                        : 'tree';
                }

                const image =
                    artwork[type][index % 2];

                const size =
                    type === 'halloweenPaw' ? 36 :
                    type === 'pumpkin' ? 45 :
                    type === 'turkey' ? 47 :
                    type === 'leaf' ? 38 :
                    type === 'tree' ? 49 : 42;

                drawArtwork(
                    page,
                    image,
                    x,
                    y,
                    size
                );
            });
        }
    }

    // ==================================================
    // TEXT HELPERS
    // ==================================================

    function hex(value) {
        const h = value.replace('#', '');

        return PDFLib.rgb(
            parseInt(h.slice(0, 2), 16) / 255,
            parseInt(h.slice(2, 4), 16) / 255,
            parseInt(h.slice(4, 6), 16) / 255
        );
    }

    function fittedText(
        page,
        text,
        font,
        size,
        minSize,
        maxWidth,
        y,
        ink,
        centerX
    ) {
        text = String(text || '');

        while (
            size > minSize &&
            font.widthOfTextAtSize(text, size) > maxWidth
        ) {
            size--;
        }

        const words = text.split(/\s+/);
        const lines = [];
        let current = '';

        for (const word of words) {
            const next = current
                ? current + ' ' + word
                : word;

            if (
                current &&
                font.widthOfTextAtSize(next, size) > maxWidth
            ) {
                lines.push(current);
                current = word;
            } else {
                current = next;
            }
        }

        if (current) lines.push(current);

        // Boxes of the drawn lines (used by Classic
        // paw sizing; ignored by other templates).
        const ascent = font.heightAtSize(size, {
            descender: false
        });
        const descent = font.heightAtSize(size) - ascent;
        const boxes = [];

        lines.slice(0, 3).forEach((value, index) => {
            const width = font.widthOfTextAtSize(
                value,
                size
            );

            const lineX = centerX - width / 2;
            const lineY = y - index * size * 1.15;

            page.drawText(value, {
                x: lineX,
                y: lineY,
                font,
                size,
                color: ink
            });

            boxes.push({
                x0: lineX,
                x1: lineX + width,
                y0: lineY - descent,
                y1: lineY + ascent
            });
        });

        return boxes;
    }

    function splitDogName(fullName) {
        const parts = fullName.trim().split(/\s+/);

        if (parts.length < 3) {
            return {
                litter: '',
                dog: fullName
            };
        }

        return {
            litter: parts.slice(0, -1).join(' '),
            dog: parts[parts.length - 1]
        };
    }

    // ==================================================
    // QR CODE
    // ==================================================

    function qrPng(url) {
        const qr = qrcode(0, 'H');

        qr.addData(url);
        qr.make();

        const count = qr.getModuleCount();
        const quiet = 4;
        const scale = 8;
        const total = (count + quiet * 2) * scale;

        const canvas = document.createElement('canvas');

        canvas.width = total;
        canvas.height = total;

        const ctx = canvas.getContext('2d');

        if (!ctx) {
            throw new Error('Cannot create QR code canvas.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, total, total);

        ctx.fillStyle = '#000000';

        for (let row = 0; row < count; row++) {
            for (let col = 0; col < count; col++) {
                if (qr.isDark(row, col)) {
                    ctx.fillRect(
                        (col + quiet) * scale,
                        (row + quiet) * scale,
                        scale,
                        scale
                    );
                }
            }
        }

        return canvas.toDataURL('image/png');
    }

    // ==================================================
    // BUILD PDF
    // ==================================================

    async function buildPdf(
        dogs,
        theme,
        logoBytes
    ) {
        const pdf = await PDFLib.PDFDocument.create();

        const titleFont = await pdf.embedFont(
            PDFLib.StandardFonts.TimesRomanBold
        );

        const bodyFont = await pdf.embedFont(
            PDFLib.StandardFonts.Helvetica
        );

        const boldFont = await pdf.embedFont(
            PDFLib.StandardFonts.HelveticaBold
        );

        const logo = await pdf.embedPng(logoBytes);

        // Generate the artwork once per PDF.
        const artwork = await createArtworkImages(
            pdf,
            theme
        );

        const W = 792;
        const H = 612;
        const center = W / 2;

        const black = hex('#111111');
        const accent = hex(THEMES[theme].accent);

        for (let i = 0; i < dogs.length; i++) {
            const dog = dogs[i];

            status(
                `Building sign ${i + 1} of ${dogs.length}...`
            );

            const page = pdf.addPage([W, H]);

            page.drawRectangle({
                x: 0,
                y: 0,
                width: W,
                height: H,
                color: PDFLib.rgb(1, 1, 1)
            });

            decorate(
                page,
                theme,
                W,
                H,
                artwork
            );

            // Boxes of everything the Classic paws must
            // stay clear of on this sign.
            const content = [];

            const names = splitDogName(dog.name);

            if (names.litter) {
                content.push(...fittedText(
                    page,
                    names.litter,
                    titleFont,
                    38,
                    23,
                    560,
                    490,
                    accent,
                    center
                ));

                content.push(...fittedText(
                    page,
                    names.dog,
                    titleFont,
                    58,
                    30,
                    560,
                    415,
                    black,
                    center
                ));
            } else {
                content.push(...fittedText(
                    page,
                    names.dog,
                    titleFont,
                    58,
                    30,
                    560,
                    460,
                    black,
                    center
                ));
            }

            content.push(...fittedText(
                page,
                dog.breed,
                bodyFont,
                29,
                18,
                550,
                345,
                black,
                center
            ));

            content.push(...fittedText(
                page,
                dog.sex,
                bodyFont,
                29,
                18,
                450,
                286,
                black,
                center
            ));

            content.push(...fittedText(
                page,
                `born ${dog.dob}`,
                bodyFont,
                29,
                18,
                450,
                227,
                black,
                center
            ));

            // ------------------------------------------
            // QR CODE - BOTTOM LEFT
            // ------------------------------------------

            const qrImage = await pdf.embedPng(
                qrPng(dog.url)
            );

            const qrX = 54;
            const qrY = 57;
            const qrSize = 112;

            page.drawRectangle({
                x: qrX - 4,
                y: qrY - 4,
                width: qrSize + 8,
                height: qrSize + 8,
                color: PDFLib.rgb(1, 1, 1)
            });

            page.drawImage(qrImage, {
                x: qrX,
                y: qrY,
                width: qrSize,
                height: qrSize
            });

            content.push({
                x0: qrX - 4,
                x1: qrX + qrSize + 4,
                y0: qrY - 4,
                y1: qrY + qrSize + 4
            });

            content.push(...fittedText(
                page,
                'Scan here for more info',
                boldFont,
                11,
                9,
                160,
                39,
                black,
                qrX + qrSize / 2
            ));

            // ------------------------------------------
            // OFFICIAL AFH LOGO - BOTTOM CENTER
            // ------------------------------------------

            const ratio = Math.min(
                190 / logo.width,
                105 / logo.height
            );

            const logoW = logo.width * ratio;
            const logoH = logo.height * ratio;

            page.drawImage(logo, {
                x: center - logoW / 2,
                y: 42,
                width: logoW,
                height: logoH
            });

            content.push({
                x0: center - logoW / 2,
                x1: center + logoW / 2,
                y0: 42,
                y1: 42 + logoH
            });

            // ------------------------------------------
            // CLASSIC PAWS - sized around the content
            // ------------------------------------------

            if (theme === 'classic') {
                drawClassicPaws(page, W, H, content);
            }
        }

        return pdf.save();
    }

    // ==================================================
    // DOWNLOAD
    // ==================================================

    function downloadPdf(bytes, filename) {
        const blob = new Blob([bytes], {
            type: 'application/pdf'
        });

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = url;
        link.download = filename;
        link.style.display = 'none';

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 5000);
    }

    console.log(
        `AFH Dog Sign Generator v${VERSION} loaded`
    );
})();
