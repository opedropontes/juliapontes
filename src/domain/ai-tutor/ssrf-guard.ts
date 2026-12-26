import { isIP } from "node:net";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "host.docker.internal",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home.arpa"];

/**
 * Verifica se um endereço IPv4 ou IPv6 pertence a uma faixa privada, loopback,
 * link-local (incluindo metadata cloud 169.254.169.254) ou reservada.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase();
  const version = isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const octets = ip.split(".").map((part) => Number.parseInt(part, 10));
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets as [number, number, number, number];
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / OCI/AWS metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }

  // IPv6
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // Unique local fc00::/7
  if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
    return true; // Link-local fe80::/10
  }
  if (ip.startsWith("ff")) return true; // Multicast
  // IPv4-mapped IPv6 (ex.: ::ffff:127.0.0.1 ou ::ffff:a9fe:a9fe)
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice("::ffff:".length);
    if (isIP(mapped) === 4) {
      return isPrivateOrReservedIp(mapped);
    }
    return true;
  }

  return false;
}

/**
 * Valida URL base de provedor compatível com OpenAI (anti-SSRF — STRIDE §1.5 / ADR-0009):
 * - Exige estritamente protocolo `https://`;
 * - Proíbe credenciais na URL (`user:pass@host`);
 * - Permite apenas porta padrão (`""` ou `"443"`);
 * - Rejeita IPs literais privados/loopback/link-local e hostnames internos.
 */
export function validateExternalProviderBaseUrl(rawUrl: string): Result<string, AppError> {
  const trimmed = rawUrl.trim().replace(/\/+$/u, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidBaseUrl"));
  }

  if (parsed.protocol !== "https:") {
    return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.httpsRequired"));
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidBaseUrl"));
  }

  if (parsed.port !== "" && parsed.port !== "443") {
    return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.invalidBaseUrl"));
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (
    host.length === 0 ||
    BLOCKED_HOSTNAMES.has(host) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.ssrfBlocked"));
  }

  if (isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.ssrfBlocked"));
    }
  } else if (!host.includes(".")) {
    return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.ssrfBlocked"));
  }

  return ok(`${parsed.origin}${parsed.pathname}`.replace(/\/+$/u, ""));
}
