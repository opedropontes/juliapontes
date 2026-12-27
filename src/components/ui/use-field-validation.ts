"use client";

import { useCallback, useMemo, useState, type FormEvent } from "react";
import { validateFormOnSubmit } from "./form-validation";

/** Elementos de formulário com validação nativa (`checkValidity`) usados pelo hook. */
export type FieldControlElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const EMPTY_FIELDS: ReadonlySet<string> = new Set();

/**
 * Calcula o próximo conjunto de campos inválidos sem mutar o conjunto atual.
 * Retorna a mesma referência quando não há mudança (evita re-render desnecessário).
 *
 * @param current Conjunto atual de ids de campos inválidos.
 * @param fieldId Id (ou `name`) do campo que mudou.
 * @param invalid Novo estado de validade do campo.
 * @returns O próprio conjunto quando nada mudou; um novo `Set` quando o estado muda.
 *
 * @example
 * nextInvalidFields(new Set(), "login-email", true); // => Set { "login-email" }
 */
export function nextInvalidFields(
  current: ReadonlySet<string>,
  fieldId: string,
  invalid: boolean,
): ReadonlySet<string> {
  if (current.has(fieldId) === invalid) return current;
  const next = new Set(current);
  if (invalid) next.add(fieldId);
  else next.delete(fieldId);
  return next;
}

/**
 * Monta o valor de `aria-describedby` combinando os hints fixos do campo, o id do erro
 * somente quando o campo está inválido (mesmo padrão do checkout: `hint + erro`) e ids extras.
 *
 * @param invalid Se o campo está inválido no estado atual.
 * @param errorId Id do elemento `FieldError` associado ao campo.
 * @param hintIds Ids de textos de apoio (opcional; separados por espaço).
 * @param extraIds Ids de avisos adicionais sempre presentes (opcional).
 * @returns Lista de ids separada por espaço, ou `undefined` quando não há nenhum.
 *
 * @example
 * buildDescribedBy(true, "login-email-error", "login-email-hint"); // => "login-email-hint login-email-error"
 */
export function buildDescribedBy(
  invalid: boolean,
  errorId: string,
  hintIds?: string,
  extraIds?: string,
): string | undefined {
  const ids = [hintIds?.trim(), invalid ? errorId : undefined, extraIds?.trim()].filter(
    (id): id is string => Boolean(id),
  );
  return ids.length > 0 ? ids.join(" ") : undefined;
}

function fieldKey(field: FieldControlElement): string | null {
  return field.id.length > 0 ? field.id : field.getAttribute("name");
}

function isFieldControl(target: EventTarget | null): target is FieldControlElement {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** Controlador retornado por `useFieldValidation` para ligar campo e mensagem de erro. */
export interface FieldValidationController {
  /** Indica se o campo (por `id`) está inválido no estado atual. */
  readonly isInvalid: (fieldId: string) => boolean;
  /** Valor de `aria-invalid` derivado do estado (`true` ou `undefined`). */
  readonly ariaInvalid: (fieldId: string) => true | undefined;
  /** Valor de `aria-describedby` com hints fixos + id do erro quando inválido + ids extras. */
  readonly describedBy: (
    fieldId: string,
    errorId: string,
    hintIds?: string,
    extraIds?: string,
  ) => string | undefined;
  /** Valida o formulário no submit (foca o 1º inválido) e marca os campos inválidos em estado. */
  readonly validateSubmit: (form: HTMLFormElement) => boolean;
  /** Sincroniza um campo específico com a validade HTML atual (útil em `onBlur`). */
  readonly syncField: (field: FieldControlElement | null) => void;
  /** Handlers para espalhar no `<form>` (`onInput`/`onBlur` borbulham e revalidam cada campo). */
  readonly formProps: {
    readonly onInput: (event: FormEvent<HTMLElement>) => void;
    readonly onBlur: (event: FormEvent<HTMLElement>) => void;
  };
  /** Limpa todo o estado de invalidez (após reset/remontagem do formulário). */
  readonly reset: () => void;
}

/**
 * Hook de validação acessível para formulários controlados: mantém em estado quais
 * campos estão inválidos para expor `aria-invalid` e incluir o `FieldError` em
 * `aria-describedby`, espelhando o `:user-invalid` do CSS sem depender só dele.
 *
 * @returns Controlador com helpers de atributos ARIA e handlers de validação do formulário.
 *
 * @example
 * const validation = useFieldValidation();
 * <form {...validation.formProps} noValidate onSubmit={(e) => { ... }}>
 *   <input id="email" aria-invalid={validation.ariaInvalid("email")}
 *     aria-describedby={validation.describedBy("email", "email-error", "email-hint")} />
 *   <FieldError id="email-error" message="E-mail inválido" />
 * </form>
 */
export function useFieldValidation(): FieldValidationController {
  const [invalidFields, setInvalidFields] = useState<ReadonlySet<string>>(EMPTY_FIELDS);

  const syncField = useCallback((field: FieldControlElement | null) => {
    if (!field) return;
    const key = fieldKey(field);
    if (!key) return;
    const invalid = !field.checkValidity();
    setInvalidFields((prev) => nextInvalidFields(prev, key, invalid));
  }, []);

  const syncFromEvent = useCallback(
    (event: FormEvent<HTMLElement>) => {
      if (isFieldControl(event.target)) syncField(event.target);
    },
    [syncField],
  );

  const validateSubmit = useCallback((form: HTMLFormElement) => {
    if (validateFormOnSubmit(form)) {
      setInvalidFields(EMPTY_FIELDS);
      return true;
    }
    const next = new Set<string>();
    form.querySelectorAll<FieldControlElement>(":invalid").forEach((field) => {
      const key = fieldKey(field);
      if (key) next.add(key);
    });
    setInvalidFields(next);
    return false;
  }, []);

  const reset = useCallback(() => setInvalidFields(EMPTY_FIELDS), []);

  const isInvalid = useCallback((fieldId: string) => invalidFields.has(fieldId), [invalidFields]);

  const ariaInvalid = useCallback(
    (fieldId: string) => (invalidFields.has(fieldId) ? true : undefined),
    [invalidFields],
  );

  const describedBy = useCallback(
    (fieldId: string, errorId: string, hintIds?: string, extraIds?: string) =>
      buildDescribedBy(invalidFields.has(fieldId), errorId, hintIds, extraIds),
    [invalidFields],
  );

  const formProps = useMemo(
    () => ({ onInput: syncFromEvent, onBlur: syncFromEvent }),
    [syncFromEvent],
  );

  return { isInvalid, ariaInvalid, describedBy, validateSubmit, syncField, formProps, reset };
}
