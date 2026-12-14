"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { ApiError, errorMessage } from "@/lib/api";

export function validateRegistration(v: { name: string; email: string; password: string }) {
  const errors: Partial<Record<"name" | "email" | "password", string>> = {};
  if (v.name.trim().length < 2) errors.name = "Enter at least 2 characters";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) errors.email = "Enter a valid email address";
  if (v.password.length < 8) errors.password = "Use at least 8 characters";
  else if (!/[A-Za-z]/.test(v.password) || !/\d/.test(v.password)) errors.password = "Include at least one letter and one number";
  return errors;
}

export function RegisterForm() {
  const { register } = useAuth();
  const router = useRouter();
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<ReturnType<typeof validateRegistration>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validateRegistration(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    setError(null);
    try {
      await register({ name: values.name.trim(), email: values.email.trim(), password: values.password });
      router.replace("/tasks");
    } catch (err) {
      setError(err instanceof ApiError && err.details ? err.details.join(", ") : errorMessage(err));
      setSubmitting(false);
    }
  }

  const bind = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: e.target.value })),
    "aria-invalid": !!errors[key],
  });

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Create your account</h1>
      <p className="mt-1 text-sm text-slate-500">New accounts start as members. An admin can change your role.</p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <Field label="Full name" error={errors.name}>
          {(id, d) => <Input id={id} aria-describedby={d} autoComplete="name" {...bind("name")} />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(id, d) => <Input id={id} aria-describedby={d} type="email" autoComplete="email" {...bind("email")} />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
          {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" {...bind("password")} />}
        </Field>
        <Button type="submit" className="w-full" loading={submitting}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-500">
          Sign in
        </Link>
      </p>
    </>
  );
}
