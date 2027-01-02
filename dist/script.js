class Math2Pic {
    constructor() {
        this.mathInput     = document.getElementById('mathInput');
        this.mathPreview   = document.getElementById('mathPreview');
        this.downloadBtn   = document.getElementById('downloadBtn');
        this.copyBtn       = document.getElementById('copyBtn');
        this.transparentBg = document.getElementById('transparentBg');
        this.exampleBtns   = document.querySelectorAll('.example-btn');
        this.sizeBtns      = document.querySelectorAll('.size-btn');
        this.symbolBtns    = document.querySelectorAll('.symbol-btn');
        this.imageScale    = 1.2;
        this.renderSeq     = 0;
        this.exporting     = false;
        this.downloadLabel = this.downloadBtn.textContent;

        this.applyPreviewScale();
        this.initEventListeners();
    }

    initEventListeners() {
        this.downloadBtn.addEventListener('click', () => this.downloadImage('png'));
        this.copyBtn.addEventListener('click', () => this.copyToClipboard());

        this.sizeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.sizeBtns.forEach(b => {
                    b.classList.remove('active');
                    b.setAttribute('aria-pressed', 'false');
                });
                btn.classList.add('active');
                btn.setAttribute('aria-pressed', 'true');
                this.imageScale = parseFloat(btn.dataset.scale);
                this.applyPreviewScale();
            });
        });

        this.symbolBtns.forEach(btn => {
            btn.addEventListener('click', () => this.insertSymbol(btn.dataset.insert));
        });

        let timeout;
        this.mathInput.addEventListener('input', () => {
            clearTimeout(timeout);
            timeout = setTimeout(() => this.renderMath(), 350);
        });

        this.exampleBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.mathInput.value = btn.getAttribute('data-formula');
                this.renderMath();
            });
        });

        this.mathInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                this.renderMath();
            }
        });
    }

    applyPreviewScale() {
        document.documentElement.style.setProperty('--preview-scale', String(this.imageScale));
    }

    insertSymbol(text) {
        const el = this.mathInput;
        const start = el.selectionStart;
        const end   = el.selectionEnd;
        const before = el.value.slice(0, start);
        const after  = el.value.slice(end);
        el.value = before + text + after;
        const cursorOffset = text.includes('{}') ? before.length + text.indexOf('{}') + 1
                           : text.includes('()') ? before.length + text.indexOf('()') + 1
                           : text === '| |'      ? before.length + 1
                           : before.length + text.length;
        el.selectionStart = el.selectionEnd = cursorOffset;
        el.focus();
        el.dispatchEvent(new Event('input'));
    }

    findMatching(str, openIdx, openChar = '(', closeChar = ')') {
        let depth = 0;
        for (let i = openIdx; i < str.length; i++) {
            if (str[i] === openChar) depth++;
            else if (str[i] === closeChar) {
                depth--;
                if (depth === 0) return i;
            }
        }
        return -1;
    }

    replaceSqrt(input) {
        let out = '';
        let i = 0;
        while (i < input.length) {
            const idx = input.indexOf('sqrt(', i);
            if (idx === -1) {
                out += input.slice(i);
                break;
            }
            out += input.slice(i, idx);
            const close = this.findMatching(input, idx + 4);
            if (close === -1) {
                out += input.slice(idx);
                break;
            }
            const inner = this.replaceSqrt(input.slice(idx + 5, close));
            out += `\\sqrt{${inner}}`;
            i = close + 1;
        }
        return out;
    }

    findOpen(str, closeIdx, openChar, closeChar) {
        let depth = 0;
        for (let i = closeIdx; i >= 0; i--) {
            if (str[i] === closeChar) depth++;
            else if (str[i] === openChar) {
                depth--;
                if (depth === 0) return i;
            }
        }
        return -1;
    }

    skipSpaceLeft(str, idx) {
        let i = idx;
        while (i >= 0 && /\s/.test(str[i])) i--;
        return i;
    }

    readAtomLeft(str, slashIdx) {
        let end = slashIdx;
        while (end > 0 && /\s/.test(str[end - 1])) end--;
        if (end <= 0) return null;

        let i = end;
        while (i > 0 && str[i - 1] === '}') {
            const open = this.findOpen(str, i - 1, '{', '}');
            if (open > 0 && (str[open - 1] === '_' || str[open - 1] === '^')) {
                i = open - 1;
                continue;
            }
            break;
        }

        let start = i;
        if (i > 0 && str[i - 1] === ')') {
            const open = this.findOpen(str, i - 1, '(', ')');
            if (open === -1) return null;
            start = open;
        } else if (i > 0 && str[i - 1] === '}') {
            const denOpen = this.findOpen(str, i - 1, '{', '}');
            if (denOpen === -1) return null;
            const beforeDen = this.skipSpaceLeft(str, denOpen - 1);
            if (beforeDen >= 0 && str[beforeDen] === '}') {
                const numOpen = this.findOpen(str, beforeDen, '{', '}');
                if (numOpen > 0) {
                    let cmd = numOpen;
                    while (cmd > 0 && /[\\a-zA-Z]/.test(str[cmd - 1])) cmd--;
                    start = cmd;
                } else {
                    start = denOpen;
                }
            } else {
                start = denOpen;
                while (start > 0 && /[\\a-zA-Z]/.test(str[start - 1])) start--;
            }
        } else {
            while (start > 0 && /[a-zA-Z0-9.\\]/.test(str[start - 1])) start--;
        }

        if (start === end) return null;
        let text = str.slice(start, end);
        let wrapped = false;
        if (text.startsWith('(') && /\)(?:[_^]\{[^}]*\})*$/.test(text)) {
            const close = text.indexOf(')');
            if (close === text.length - 1) {
                text = text.slice(1, -1);
                wrapped = true;
            }
        }
        return { start, end, text, wrapped };
    }

    consumeScripts(str, end) {
        let i = end;
        while (i < str.length && (str[i] === '_' || str[i] === '^')) {
            if (str[i + 1] === '{') {
                const close = this.findMatching(str, i + 1, '{', '}');
                if (close === -1) break;
                i = close + 1;
            } else if (/\d/.test(str[i + 1] || '')) {
                i += 1;
                while (i < str.length && /\d/.test(str[i])) i++;
            } else if (/[a-zA-Z]/.test(str[i + 1] || '')) {
                i += 2;
            } else {
                break;
            }
        }
        return i;
    }

    readAtomRight(str, slashIdx) {
        let i = slashIdx + 1;
        while (i < str.length && /\s/.test(str[i])) i++;
        if (i >= str.length) return null;
        if (str[i] === '(') {
            const close = this.findMatching(str, i);
            if (close === -1) return null;
            const end = this.consumeScripts(str, close + 1);
            const text = end > close + 1 ? str.slice(i, end) : str.slice(i + 1, close);
            return { start: i, end, text, wrapped: true };
        }
        if (str[i] === '\\') {
            let j = i + 1;
            while (j < str.length && /[a-zA-Z]/.test(str[j])) j++;
            const command = str.slice(i, j);
            if (str[j] === '{') {
                const close = this.findMatching(str, j, '{', '}');
                if (close !== -1) {
                    j = close + 1;
                    if (command === '\\frac') {
                        let k = j;
                        while (k < str.length && /\s/.test(str[k])) k++;
                        if (str[k] === '{') {
                            const denClose = this.findMatching(str, k, '{', '}');
                            if (denClose !== -1) j = denClose + 1;
                        }
                    }
                }
            }
            j = this.consumeScripts(str, j);
            return { start: i, end: j, text: str.slice(i, j), wrapped: false };
        }
        let j = i;
        while (j < str.length && /[a-zA-Z0-9.]/.test(str[j])) j++;
        if (j === i) return null;
        j = this.consumeScripts(str, j);
        return { start: i, end: j, text: str.slice(i, j), wrapped: false };
    }

    replaceFractions(input) {
        let latex = input;
        for (let guard = 0; guard < 40; guard++) {
            const slash = latex.indexOf('/');
            if (slash === -1) break;
            const left = this.readAtomLeft(latex, slash);
            const right = this.readAtomRight(latex, slash);
            if (!left || !right) {
                latex = latex.slice(0, slash) + '∕' + latex.slice(slash + 1);
                continue;
            }
            const frac = `\\frac{${left.text}}{${right.text}}`;
            latex = latex.slice(0, left.start) + frac + latex.slice(right.end);
        }
        return latex.replace(/∕/g, '/');
    }

    convertToLatex(input) {
        let latex = input;
        latex = latex.replace(/\b(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)\b/g, '\\$1');
        latex = latex.replace(/\binfinity\b/g, '\\infty');
        latex = latex.replace(/\bapprox\b/g, '\\approx');
        latex = latex.replace(/\bangle\b/g, '\\angle');
        latex = latex.replace(/\bintegral\b/g, '\\int');
        latex = latex.replace(/\bsum\b/g, '\\sum');
        latex = latex.replace(/\blim\b/g, '\\lim');
        latex = latex.replace(/\b(sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|exp)\b/g, '\\$1');
        latex = this.replaceSqrt(latex);
        latex = latex.replace(/\+\/-/g, '\\pm');
        latex = latex.replace(/-\+/g, '\\mp');
        latex = latex.replace(/([a-zA-Z0-9)}\]])_\{([^}]+)\}/g, '$1_{$2}');
        latex = latex.replace(/([a-zA-Z0-9)}\]])\^\{([^}]+)\}/g, '$1^{$2}');
        latex = latex.replace(/([a-zA-Z0-9)}\]])_(\d+|[a-zA-Z])/g, '$1_{$2}');
        latex = latex.replace(/([a-zA-Z0-9)}\]])\^(\d+|[a-zA-Z])/g, '$1^{$2}');
        latex = this.replaceFractions(latex);
        latex = latex.replace(/(\\(?:lim|sum|int))_\{([^}]+)\}\^\{([^}]+)\}/g, '$1_{$2}^{$3}');
        latex = latex.replace(/(\\(?:lim|sum|int))_\{([^}]+)\}/g, '$1_{$2}');
        latex = latex.replace(/(\\lim)_([a-zA-Z0-9]+)\s*->\s*([a-zA-Z0-9\\infty]+)/g, '$1_{$2 \\to $3}');
        latex = latex.replace(/<->/g, '\\leftrightarrow');
        latex = latex.replace(/->/g, '\\to');
        latex = latex.replace(/<=/g, '\\leq');
        latex = latex.replace(/>=/g, '\\geq');
        latex = latex.replace(/!=/g, '\\neq');
        latex = latex.replace(/\*/g, ' \\cdot ');
        return latex;
    }

    setPreviewMessage(text, isError = false) {
        this.mathPreview.textContent = text;
        this.mathPreview.classList.toggle('is-error', isError);
        this.mathPreview.classList.remove('has-content');
    }

    async renderMath() {
        const input = this.mathInput.value.trim();
        const seq = ++this.renderSeq;

        this.copyBtn.disabled = !input;

        if (!input) {
            delete this.mathPreview.dataset.rendering;
            this.setPreviewMessage('Din ekvation kommer att visas här...');
            this.setDownloadEnabled(false);
            return;
        }

        try {
            this.mathPreview.dataset.rendering = '1';
            this.mathPreview.innerHTML = '<div class="loading" aria-hidden="true"></div>Renderar...';
            this.mathPreview.classList.remove('is-error');
            const latex = this.convertToLatex(input);
            if (seq !== this.renderSeq) return;
            await this.ensureMathJax(seq);
            if (seq !== this.renderSeq) return;
            this.mathPreview.innerHTML = `$$${latex}$$`;
            if (window.MathJax?.typesetPromise) {
                await window.MathJax.typesetPromise([this.mathPreview]);
            } else {
                throw new Error('MathJax is not ready');
            }
            if (seq !== this.renderSeq) return;
            if (!this.mathPreview.querySelector('svg')) {
                throw new Error('MathJax render produced no equation');
            }
            this.mathPreview.classList.remove('is-error');
            this.mathPreview.classList.add('has-content');
            this.setDownloadEnabled(true);
        } catch (error) {
            if (seq !== this.renderSeq) return;
            console.error('Rendering error:', error);
            const loadFailed = /MathJax/i.test(error?.message || '');
            this.setPreviewMessage(
                loadFailed
                    ? 'Kunde inte ladda matematikrenderaren. Kontrollera nätverket och ladda om sidan.'
                    : 'Fel vid rendering av ekvation. Kontrollera din syntax.',
                true
            );
            this.setDownloadEnabled(false);
        } finally {
            if (seq === this.renderSeq) delete this.mathPreview.dataset.rendering;
        }
    }

    setDownloadEnabled(enabled) {
        if (this.exporting) return;
        this.downloadBtn.disabled = !enabled;
    }

    async ensureMathJax(seq) {
        if (window.MathJax?.typesetPromise) return;
        this.mathPreview.innerHTML = '<div class="loading" aria-hidden="true"></div>Laddar matematikrenderaren...';
        if (window.MathJax?.startup?.promise) {
            try {
                await window.MathJax.startup.promise;
            } catch (error) {
                throw new Error('MathJax failed to start');
            }
            return;
        }
        for (let i = 0; i < 200; i++) {
            await new Promise(resolve => setTimeout(resolve, 150));
            if (seq !== this.renderSeq) return;
            if (window.MathJax?.typesetPromise) return;
            if (window.MathJax?.startup?.promise) {
                try {
                    await window.MathJax.startup.promise;
                } catch (error) {
                    throw new Error('MathJax failed to start');
                }
                return;
            }
        }
        throw new Error('MathJax is not ready');
    }

    async downloadImage(format = 'png') {
        const svgElement = this.mathPreview.querySelector('svg');
        if (!svgElement) {
            alert('Ingen ekvation att ladda ner. Rendera en ekvation först.');
            return;
        }
        this.exporting = true;
        this.downloadBtn.disabled = true;
        this.downloadBtn.textContent = 'Skapar bild...';
        try {
            await this.convertSVGToCanvas(svgElement, format);
        } catch (error) {
            console.error('Download error:', error);
            this.fallbackTextDownload(format);
        } finally {
            this.exporting = false;
            this.downloadBtn.textContent = this.downloadLabel;
            this.downloadBtn.disabled = !this.mathPreview.querySelector('svg');
        }
    }

    convertSVGToCanvas(svgElement, format) {
        const transparent = format === 'png' && this.transparentBg.checked;
        const standalone = this.buildStandaloneSVG(svgElement, 24, transparent);
        return this.rasterizeStandaloneSVG(standalone, format, transparent);
    }

    measureUnitPx(unit, fontSizePx) {
        const probe = document.createElement('div');
        probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;font-size:${fontSizePx}px;width:1${unit};height:1${unit};`;
        document.body.appendChild(probe);
        const px = probe.getBoundingClientRect().width;
        probe.remove();
        return px;
    }

    parseLengthToPx(value, fallback, fontSizePx) {
        if (!value) return fallback;
        const match = String(value).trim().match(/^([0-9]*\.?[0-9]+)(ex|em|px)?$/i);
        if (!match) return fallback;
        const amount = parseFloat(match[1]);
        const unit = (match[2] || 'px').toLowerCase();
        if (unit === 'px') return amount;
        const unitPx = this.measureUnitPx(unit, fontSizePx);
        return amount * (unitPx || fallback);
    }

    buildStandaloneSVG(svgElement, padding = 24, transparent = false) {
        const clone = svgElement.cloneNode(true);
        clone.removeAttribute('style');

        const rect = svgElement.getBoundingClientRect();
        const referenceFontPx = 18;
        let naturalWidth = this.parseLengthToPx(svgElement.getAttribute('width'), rect.width, referenceFontPx);
        let naturalHeight = this.parseLengthToPx(svgElement.getAttribute('height'), rect.height, referenceFontPx);
        if (!naturalWidth || !naturalHeight) {
            naturalWidth = Math.max(rect.width, 1);
            naturalHeight = Math.max(rect.height, 1);
        }

        const previewScale = this.imageScale || 1;
        const exportScale = 2 * previewScale;
        const width = Math.max(2, Math.ceil(naturalWidth * exportScale) + padding * 2);
        const height = Math.max(2, Math.ceil(naturalHeight * exportScale) + padding * 2);

        let viewBox = svgElement.getAttribute('viewBox');
        if (!viewBox) {
            try {
                const bbox = svgElement.getBBox();
                viewBox = `${bbox.x} ${bbox.y} ${bbox.width} ${bbox.height}`;
            } catch (e) {
                viewBox = `0 0 ${naturalWidth} ${naturalHeight}`;
            }
        }

        clone.setAttribute('width', String(Math.ceil(naturalWidth * exportScale)));
        clone.setAttribute('height', String(Math.ceil(naturalHeight * exportScale)));
        clone.setAttribute('viewBox', viewBox);
        clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');

        const serializer = new XMLSerializer();
        const inner = serializer.serializeToString(clone);
        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
            transparent ? '' : '<rect width="100%" height="100%" fill="white"/>',
            `<g transform="translate(${padding}, ${padding})">${inner}</g>`,
            '</svg>'
        ].join('');
    }

    loadSvgImage(svgString) {
        return new Promise((resolve, reject) => {
            const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => resolve({ img, cleanup: () => URL.revokeObjectURL(url) });
            img.onerror = () => {
                URL.revokeObjectURL(url);
                try {
                    const dataUrl = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)));
                    const img2 = new Image();
                    img2.onload = () => resolve({ img: img2, cleanup: null });
                    img2.onerror = () => reject(new Error('Image load failed'));
                    img2.src = dataUrl;
                } catch (e) {
                    reject(e);
                }
            };
            img.src = url;
        });
    }

    async rasterizeStandaloneSVG(svgString, format, transparent = false) {
        const { img, cleanup } = await this.loadSvgImage(svgString);
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height) {
            if (cleanup) cleanup();
            throw new Error('Exported SVG had no size');
        }

        const maxSide = 4096;
        const fit = Math.min(1, maxSide / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * fit));
        canvas.height = Math.max(1, Math.round(height * fit));
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (!transparent) {
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        if (cleanup) cleanup();

        const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
        const blobOut = await new Promise(resolve => canvas.toBlob(resolve, mimeType, format === 'jpg' ? 0.92 : 1.0));
        if (!blobOut) {
            this.fallbackTextDownload(format);
            return;
        }
        const outUrl = URL.createObjectURL(blobOut);
        const a = document.createElement('a');
        a.href = outUrl;
        a.download = `matematik-ekvation.${format === 'jpg' ? 'jpg' : 'png'}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(outUrl);
    }

    async copyToClipboard() {
        const input = this.mathInput.value.trim();
        if (!input) {
            alert('Ingen ekvation att kopiera. Skriv en ekvation först.');
            return;
        }
        if (!navigator.clipboard?.writeText) {
            alert('Din webbläsare stöder inte kopiering till urklipp.');
            return;
        }
        try {
            const unicode = this.convertToUnicode(input);
            await navigator.clipboard.writeText(unicode);
            this.copyBtn.textContent = '✓ Kopierad!';
            setTimeout(() => { this.copyBtn.textContent = 'Kopiera till urklipp som text*'; }, 2000);
        } catch (err) {
            console.error('Clipboard error:', err);
            alert('Misslyckades med att kopiera till urklipp.');
        }
    }

    convertToUnicode(input) {
        const superMap = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','n':'ⁿ','i':'ⁱ','+':'⁺','-':'⁻','a':'ᵃ','b':'ᵇ','c':'ᶜ','k':'ᵏ','m':'ᵐ','p':'ᵖ','r':'ʳ','s':'ˢ','t':'ᵗ','x':'ˣ','y':'ʸ','z':'ᶻ' };
        const subMap   = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','n':'ₙ','i':'ᵢ','a':'ₐ','k':'ₖ','m':'ₘ','r':'ᵣ','s':'ₛ','t':'ₜ','u':'ᵤ','v':'ᵥ','x':'ₓ' };
        const greekMap = { alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',upsilon:'υ',phi:'φ',chi:'χ',psi:'ψ',omega:'ω' };

        let s = input;
        s = s.replace(/\b(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)\b/gi,
            m => greekMap[m.toLowerCase()] || m);
        s = s.replace(/\binfinity\b/gi, '∞');
        s = s.replace(/\bapprox\b/gi, '≈');
        s = s.replace(/\bangle\b/gi, '∠');
        s = s.replace(/\bsqrt\(([^)]+)\)/g, '√($1)');
        s = s.replace(/\bintegral\b/gi, '∫');
        s = s.replace(/\bsum\b/gi, 'Σ');
        s = s.replace(/\blim\b/gi, 'lim');
        s = s.replace(/\(([^)]+)\)\/\(([^)]+)\)/g, '($1)/($2)');
        s = s.replace(/\^\{([^}]+)\}/g, (_, exp) =>
            [...exp].map(c => superMap[c] || c).join(''));
        s = s.replace(/\^(\d+|[a-zA-Z])/g, (_, exp) =>
            [...exp].map(c => superMap[c] || c).join(''));
        s = s.replace(/_\{([^}]+)\}/g, (_, sub) =>
            [...sub].map(c => subMap[c] || c).join(''));
        s = s.replace(/_(\d+|[a-zA-Z])/g, (_, sub) =>
            [...sub].map(c => subMap[c] || c).join(''));
        s = s.replace(/<->/g, '↔');
        s = s.replace(/->/g, '→');
        s = s.replace(/<=/g, '≤');
        s = s.replace(/>=/g, '≥');
        s = s.replace(/!=/g, '≠');
        s = s.replace(/\+\/-/g, '±');
        s = s.replace(/-\+/g, '∓');
        s = s.replace(/\*/g, '·');
        return s;
    }

    fallbackTextDownload(format) {
        const text = this.convertToUnicode(this.mathInput.value.trim()) || this.mathInput.value;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        ctx.font = '32px "Times New Roman", serif';
        const metrics = ctx.measureText(text);
        canvas.width = Math.max(320, Math.ceil(metrics.width) + 64);
        canvas.height = 140;
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'black';
        ctx.font = '32px "Times New Roman", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvas.width / 2, 58);
        ctx.font = '14px sans-serif';
        ctx.fillText('(Förenklad textversion)', canvas.width / 2, 104);
        const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
        canvas.toBlob((blob) => {
            if (!blob) { alert('Misslyckades med att skapa bild.'); return; }
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `matematik-ekvation.${format === 'jpg' ? 'jpg' : 'png'}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        }, mimeType, 0.92);
    }
}

function startApp() {
    if (window.__math2picStarted) return;
    window.__math2picStarted = true;
    new Math2Pic();
}

function showMathJaxLoadError() {
    const preview = document.getElementById('mathPreview');
    if (!preview || preview.classList.contains('has-content') || preview.dataset.rendering === '1' || preview.querySelector('svg') || preview.dataset.loadErrorShown === '1') return;
    preview.dataset.loadErrorShown = '1';
    preview.textContent = 'Kunde inte ladda matematikrenderaren. Kontrollera nätverket och ladda om sidan.';
    preview.classList.add('is-error');
}

function waitForMathJax() {
    startApp();
    const started = Date.now();
    const watch = () => {
        if (window.MathJax?.startup?.promise) {
            window.MathJax.startup.promise.catch(showMathJaxLoadError);
            return;
        }
        if (Date.now() - started > 15000) showMathJaxLoadError();
        setTimeout(watch, 150);
    };
    watch();
}

document.addEventListener('DOMContentLoaded', waitForMathJax);
