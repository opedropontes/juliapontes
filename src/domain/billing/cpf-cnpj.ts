/**
 * Remove pontuação e retorna apenas dígitos de um CPF ou CNPJ.
 */
export function stripDocumentDigits(raw: string): string {
  return raw.replace(/\D/gu, "");
}

function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/u.test(digits)) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

function isValidCnpj(digits: string): boolean {
  if (digits.length !== 14 || /^(\d)\1{13}$/u.test(digits)) {
    return false;
  }

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  const calcDigit = (weights: readonly number[]): number => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
      sum += Number(digits[i]) * (weights[i] ?? 0);
    }
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };

  return calcDigit(weights1) === Number(digits[12]) && calcDigit(weights2) === Number(digits[13]);
}

/**
 * Valida CPF (11 dígitos) ou CNPJ (14 dígitos) com dígitos verificadores oficiais.
 */
export function isValidCpfOrCnpj(raw: string): boolean {
  const digits = stripDocumentDigits(raw);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}

/**
 * Formata os 11 dígitos de um CPF como `000.000.000-00` (para certificados e recibos).
 */
export function formatCpf(raw: string): string {
  const digits = stripDocumentDigits(raw);
  if (digits.length !== 11) return digits;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

/**
 * Mascara o CPF para a página pública de verificação: mantém apenas os 2 últimos dígitos
 * (`***.***.***-NN`), sem expor o número completo.
 */
export function maskCpf(raw: string): string {
  const digits = stripDocumentDigits(raw);
  const tail = digits.slice(-2).padStart(2, "*");
  return `***.***.***-${tail}`;
}
