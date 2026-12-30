import { BadRequestException } from "@nestjs/common";
import { isEmail } from "class-validator";
import type { Answers, FormField } from "../db/schema.js";

const MAX_LENGTH = { textarea: 4000, other: 300 };

/** Checks submitted answers against the event's form. Answers to unknown questions are dropped. */
export function checkAnswers(fields: FormField[], input: Record<string, unknown>): Answers {
  const answers: Answers = {};
  for (const field of fields) {
    const raw = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    const fail = (why: string): never => {
      throw new BadRequestException(`${field.label}: ${why}`);
    };

    if (field.type === "checkbox") {
      const picked = raw ?? [];
      if (!Array.isArray(picked) || picked.some((p) => !field.options.includes(p))) fail("please choose from the list.");
      const unique = [...new Set(picked as string[])];
      if (field.required && !unique.length) fail("please choose at least one.");
      answers[field.id] = unique;
      continue;
    }

    if (raw !== undefined && raw !== null && typeof raw !== "string") fail("this answer is not valid.");
    const value = ((raw as string | null | undefined) ?? "").trim();
    if (!value) {
      if (field.required) fail("please fill this in.");
      answers[field.id] = "";
      continue;
    }
    if (value.length > (field.type === "textarea" ? MAX_LENGTH.textarea : MAX_LENGTH.other)) fail("this answer is too long.");
    if (field.type === "email" && !isEmail(value)) fail("please enter a valid email address.");
    if (field.type === "number" && !/^\d+(\.\d+)?$/.test(value)) fail("please enter a number.");
    if (field.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))) fail("please enter a valid date.");
    if ((field.type === "select" || field.type === "radio") && !field.options.includes(value)) fail("please choose from the list.");
    answers[field.id] = value;
  }
  return answers;
}

/** Finds the person's name and email among the answers, for the sign-up list. */
export function pickNameEmail(fields: FormField[], answers: Answers) {
  const nameField = fields.find((f) => f.type === "text" && /name/i.test(f.label)) ?? fields.find((f) => f.type === "text");
  const emailField = fields.find((f) => f.type === "email");
  const read = (f?: FormField) => (f ? String(answers[f.id] ?? "") : "");
  return { name: read(nameField), email: read(emailField) };
}
