/* ═══════════════════════════════════════════════════════════════════
   PDF Combiner – app.js
   100 % client-side · pdf-lib for merging · pdf.js for thumbnails
   ═══════════════════════════════════════════════════════════════════ */

const { PDFDocument } = PDFLib;

const app = (() => {
    // ── State ────────────────────────────────────────────────────
    const state = [
        { bytes: null, pdfDoc: null, selected: new Set(), totalPages: 0, name: '' },
        { bytes: null, pdfDoc: null, selected: new Set(), totalPages: 0, name: '' },
    ];

    // ── DOM refs ─────────────────────────────────────────────────
    const fileInputs = [document.getElementById('file1'), document.getElementById('file2')];
    const dropZones  = [document.getElementById('drop1'), document.getElementById('drop2')];
    const grids      = [document.getElementById('grid1'), document.getElementById('grid2')];
    const counts     = [document.getElementById('count1'), document.getElementById('count2')];
    const fnames     = [document.getElementById('fname1'), document.getElementById('fname2')];
    const ctrls      = [document.getElementById('ctrl1'), document.getElementById('ctrl2')];

    // ── Init events ──────────────────────────────────────────────
    fileInputs.forEach((input, i) => {
        input.addEventListener('change', (e) => {
            if (e.target.files[0]) handleFile(i, e.target.files[0]);
        });
    });

    dropZones.forEach((zone, i) => {
        zone.addEventListener('dragover', (e) => {
            e.preventDefault();
            zone.classList.add('drag-over');
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
        zone.addEventListener('drop', (e) => {
            e.preventDefault();
            zone.classList.remove('drag-over');
            const file = e.dataTransfer.files[0];
            if (file && file.type === 'application/pdf') handleFile(i, file);
            else toast('Please drop a PDF file.', 'error');
        });
    });

    // ── Handle file ──────────────────────────────────────────────
    async function handleFile(index, file) {
        const s = state[index];
        try {
            const arrayBuf = await file.arrayBuffer();
            s.bytes = new Uint8Array(arrayBuf);

            // Load with pdf.js for thumbnails
            s.pdfDoc = await pdfjsLib.getDocument({ data: s.bytes.slice() }).promise;
            s.totalPages = s.pdfDoc.numPages;
            s.name = file.name;

            // Select all pages by default
            s.selected.clear();
            for (let p = 0; p < s.totalPages; p++) s.selected.add(p);

            // Update UI
            fnames[index].textContent = file.name;
            ctrls[index].style.display = 'flex';
            dropZones[index].classList.add('loaded');

            updateCount(index);
            renderGrid(index);
        } catch (err) {
            console.error(err);
            toast(`Failed to load PDF: ${err.message}`, 'error');
        }
    }

    // ── Render page grid ─────────────────────────────────────────
    async function renderGrid(index) {
        const s = state[index];
        const grid = grids[index];
        grid.innerHTML = '';

        for (let p = 0; p < s.totalPages; p++) {
            const card = document.createElement('div');
            card.className = 'page-card' + (s.selected.has(p) ? ' selected' : '');
            card.dataset.page = p;
            card.setAttribute('role', 'checkbox');
            card.setAttribute('aria-checked', s.selected.has(p));
            card.setAttribute('aria-label', `Page ${p + 1}`);
            card.tabIndex = 0;

            card.innerHTML = `
                <div class="page-card__thumb page-card__thumb--loading"></div>
                <div class="page-card__label">
                    <span class="page-card__check">✓</span>
                    Page ${p + 1}
                </div>
            `;

            card.addEventListener('click', () => togglePage(index, p, card));
            card.addEventListener('keydown', (e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    togglePage(index, p, card);
                }
            });

            grid.appendChild(card);

            // Render thumbnail (async, non-blocking)
            renderThumb(s.pdfDoc, p, card.querySelector('.page-card__thumb'));
        }
    }

    async function renderThumb(pdfDoc, pageIdx, container) {
        try {
            const page = await pdfDoc.getPage(pageIdx + 1);
            const vp = page.getViewport({ scale: 0.5 });

            const canvas = document.createElement('canvas');
            canvas.width = vp.width;
            canvas.height = vp.height;
            const ctx = canvas.getContext('2d');

            await page.render({ canvasContext: ctx, viewport: vp }).promise;

            container.classList.remove('page-card__thumb--loading');
            container.innerHTML = '';
            container.appendChild(canvas);
        } catch (err) {
            container.classList.remove('page-card__thumb--loading');
            container.innerHTML = '<span style="color:#888;font-size:.7rem">⚠️</span>';
        }
    }

    // ── Toggle page selection ────────────────────────────────────
    function togglePage(index, pageIdx, card) {
        const s = state[index];
        if (s.selected.has(pageIdx)) {
            s.selected.delete(pageIdx);
            card.classList.remove('selected');
            card.setAttribute('aria-checked', 'false');
        } else {
            s.selected.add(pageIdx);
            card.classList.add('selected');
            card.setAttribute('aria-checked', 'true');
        }
        updateCount(index);
    }

    function updateCount(index) {
        const s = state[index];
        counts[index].textContent = `${s.selected.size} of ${s.totalPages} pages selected`;
    }

    // ── Select / Deselect all ────────────────────────────────────
    function selectAll(index) {
        const s = state[index];
        s.selected.clear();
        for (let p = 0; p < s.totalPages; p++) s.selected.add(p);
        refreshCards(index);
    }

    function deselectAll(index) {
        state[index].selected.clear();
        refreshCards(index);
    }

    function refreshCards(index) {
        const s = state[index];
        grids[index].querySelectorAll('.page-card').forEach((card) => {
            const p = parseInt(card.dataset.page, 10);
            const sel = s.selected.has(p);
            card.classList.toggle('selected', sel);
            card.setAttribute('aria-checked', sel);
        });
        updateCount(index);
    }

    // ── Combine PDFs ─────────────────────────────────────────────
    async function combine() {
        if (!state[0].bytes || !state[1].bytes) {
            toast('Please select both PDF files first.', 'error');
            return;
        }

        const pages1 = [...state[0].selected].sort((a, b) => a - b);
        const pages2 = [...state[1].selected].sort((a, b) => a - b);

        if (pages1.length === 0 && pages2.length === 0) {
            toast('Select at least one page from either PDF.', 'error');
            return;
        }

        try {
            const merged = await PDFDocument.create();

            // Copy pages from PDF 1
            const src1 = await PDFDocument.load(state[0].bytes);
            if (pages1.length > 0) {
                const copied1 = await merged.copyPages(src1, pages1);
                copied1.forEach((p) => merged.addPage(p));
            }

            // Copy pages from PDF 2
            const src2 = await PDFDocument.load(state[1].bytes);
            if (pages2.length > 0) {
                const copied2 = await merged.copyPages(src2, pages2);
                copied2.forEach((p) => merged.addPage(p));
            }

            // Download
            const pdfBytes = await merged.save();
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);

            const a = document.createElement('a');
            a.href = url;
            a.download = 'combined.pdf';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);

            toast(`✅ Combined! ${pages1.length} + ${pages2.length} = ${pages1.length + pages2.length} pages`, 'success');
        } catch (err) {
            console.error(err);
            toast(`Failed to combine: ${err.message}`, 'error');
        }
    }

    // ── Toast helper ─────────────────────────────────────────────
    function toast(msg, type = '') {
        const el = document.getElementById('toast');
        el.textContent = msg;
        el.className = 'toast show ' + type;
        clearTimeout(el._timer);
        el._timer = setTimeout(() => { el.className = 'toast'; }, 3500);
    }

    // ── Public API ───────────────────────────────────────────────
    return { selectAll, deselectAll, combine };
})();
