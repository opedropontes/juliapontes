import { describe, expect, it } from "vitest";
import { detectMediaFormatByMagicBytes, validateMediaUploadBytes } from "@/domain/media/media-security";
import { MAX_SVG_UPLOAD_BYTES, sanitizeSvg } from "@/domain/media/svg-sanitizer";

const VALID_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><title>Marca</title><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8E3524"/><stop offset="1" stop-color="#233D58"/></linearGradient></defs><g fill="url(#g1)" transform="translate(1 1)"><path d="M0 0h24v24H0z" fill-rule="evenodd"/><circle cx="12" cy="12" r="4" opacity="0.8"/><rect x="2" y="2" width="6" height="6" rx="1"/><line x1="0" y1="0" x2="4" y2="4" stroke="#000" stroke-width="2"/><polyline points="0,0 4,4"/><polygon points="0,0 4,0 2,3"/></g></svg>';

const svgBytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * Sanitizador de SVG (ADR-0011 §4 / plano T04.4): whitelist estrita de elementos e atributos
 * (sem script, foreignObject, style, on*, href externo ou url() remoto) — qualquer coisa
 * fora da lista reprova o arquivo inteiro (`null` → 400 no upload).
 */
describe("domain/media/svg-sanitizer — sanitizeSvg", () => {
  it("mantém um SVG válido com viewBox, path, gradiente e título (sem o prólogo XML)", () => {
    const withProlog = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- logo -->\n${VALID_SVG}`;
    const clean = sanitizeSvg(withProlog);
    expect(clean).not.toBeNull();
    expect(clean).not.toContain("<?xml");
    expect(clean).not.toContain("<!--");
    expect(clean).toContain('viewBox="0 0 24 24"');
    expect(clean).toContain('<path d="M0 0h24v24H0z"');
    expect(clean).toContain('<linearGradient id="g1"');
    expect(clean).toContain("<title>Marca</title>");
  });

  it("reprova SVG com <script>, <foreignObject>, <style>, <image>, <use> ou <a>", () => {
    const malicious = [
      `${VALID_SVG}<script>alert(1)</script>`,
      `${VALID_SVG.slice(0, -6)}<script>alert(1)</script></svg>`,
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.test/x.css);</style></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.test/a.png"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><use href="#x"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>',
    ];
    for (const bad of malicious) {
      expect(sanitizeSvg(bad), bad.slice(0, 80)).toBeNull();
    }
  });

  it("reprova atributos de evento (on*), style, href/xlink:href e url() remoto ou javascript:", () => {
    const malicious = [
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" onclick="alert(1)"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" style="fill:url(https://evil.test/x)"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" fill="url(https://evil.test/x)"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" fill="javascript:alert(1)"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><rect xlink:href="https://evil.test/x"/></svg>',
    ];
    for (const bad of malicious) {
      expect(sanitizeSvg(bad), bad.slice(0, 90)).toBeNull();
    }
  });

  it("reprova DOCTYPE/ENTITY, instruções de processamento, raiz não-svg e XML malformado", () => {
    const malicious = [
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"/>',
      '<?xml-stylesheet type="text/xsl" href="https://evil.test/x.xsl"?><svg xmlns="http://www.w3.org/2000/svg"/>',
      '<html><body><svg xmlns="http://www.w3.org/2000/svg"/></body></html>',
      '<svg xmlns="http://www.w3.org/2000/svg"><g></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"></svg><svg xmlns="http://www.w3.org/2000/svg"></svg>',
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'>texto solto</svg>",
      "",
      "   ",
      "não é svg",
    ];
    for (const bad of malicious) {
      expect(sanitizeSvg(bad), JSON.stringify(bad.slice(0, 90))).toBeNull();
    }
  });

  it("aceita gradiente interno url(#id) e entidades XML básicas (&amp;)", () => {
    const okSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><defs><linearGradient id="grad"><stop offset="0" stop-color="#fff"/></linearGradient></defs><title>A &amp; B</title><rect width="8" height="8" fill="url(#grad)"/></svg>';
    expect(sanitizeSvg(okSvg)).not.toBeNull();
  });
});

describe("domain/media/media-security — upload de SVG (≤ 1 MB)", () => {
  it("detecta image/svg+xml por magic bytes (com BOM, espaços ou prólogo XML)", () => {
    const plain = detectMediaFormatByMagicBytes(svgBytes(VALID_SVG));
    expect(plain).toEqual({ mimeType: "image/svg+xml", kind: "IMAGE", extension: "svg" });

    const prolog = detectMediaFormatByMagicBytes(
      svgBytes(`\uFEFF  <?xml version="1.0"?>\n<svg viewBox="0 0 1 1"></svg>`),
    );
    expect(prolog?.mimeType).toBe("image/svg+xml");

    expect(detectMediaFormatByMagicBytes(svgBytes("apenas um texto qualquer, não svg"))).toBeNull();
  });

  it("validateMediaUploadBytes aceita SVG até 1 MB e recusa acima com 413 (mensagem própria)", () => {
    const accepted = validateMediaUploadBytes(svgBytes(VALID_SVG));
    expect(accepted.ok).toBe(true);
    if (accepted.ok) expect(accepted.data.mimeType).toBe("image/svg+xml");

    const huge = new Uint8Array(MAX_SVG_UPLOAD_BYTES + 1);
    huge.set(svgBytes(VALID_SVG), 0);
    huge.fill(0x20, VALID_SVG.length);
    const rejected = validateMediaUploadBytes(huge);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error.httpStatus).toBe(413);
      expect(rejected.error.messageKey).toBe("adminStudio.errors.svgTooLarge");
    }
  });
});
