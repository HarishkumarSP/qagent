import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { NewProjectInput } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ChipsInput } from "@/components/ChipsInput";
import { useCreateProject } from "@/lib/api";

type Form = NewProjectInput;
type Errors = Partial<Record<keyof Form, string>>;

const initial: Form = {
  name: "",
  base_url: "",
  needs_login: true,
  login_url: "",
  login_user: "",
  password: "",
  requirements_md: "",
  allowed_paths: [],
  blocked_words: ["Delete"],
  jira_auto_create: false,
};

export function NewProjectPage() {
  const navigate = useNavigate();
  const create = useCreateProject();
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Suggest the login URL while the base URL is typed, until the user edits it themselves.
  const suggestLogin = (base: string) => (base.trim() ? `${base.trim().replace(/\/+$/, "")}/login` : "");
  function onBaseUrlChange(value: string) {
    if (form.login_url === suggestLogin(form.base_url)) set("login_url", suggestLogin(value));
    set("base_url", value);
  }

  async function onUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(md|txt|markdown)$/i.test(file.name)) return toast.error("Upload a .md or .txt file");
    if (file.size > 200_000) return toast.error("Requirements file is larger than 200 KB");
    set("requirements_md", await file.text());
    toast.success(`Loaded ${file.name}`);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = NewProjectInput.safeParse(form);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as keyof Form;
        next[k] ??= issue.message;
      }
      setErrors(next);
      toast.error("Please fix the highlighted fields");
      return;
    }
    try {
      const project = await create.mutateAsync(parsed.data);
      setForm(initial); // drop the password from memory
      toast.success("Project created");
      navigate(`/projects/${project.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the project");
    }
  }

  return (
    <div className="max-w-3xl p-8">
      <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Projects
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">New project</h1>
      <p className="mt-1 text-sm text-muted-foreground">Point QAgent at a test or staging app. Never production.</p>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-8">
        <Section title="App">
          <Field id="name" label="Project name" error={errors.name}>
            <Input id="name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="School Onboarding" />
          </Field>
          <Field id="base_url" label="Base URL" error={errors.base_url}>
            <Input id="base_url" value={form.base_url} onChange={(e) => onBaseUrlChange(e.target.value)} placeholder="http://localhost:4000" />
          </Field>
        </Section>

        <Section title="Test login">
          <div className="flex items-center justify-between rounded-lg border border-border p-4">
            <div>
              <Label htmlFor="needs_login">The app needs a login</Label>
              <p className="mt-1 text-xs text-muted-foreground">Turn off for a public website. QAgent then tests it without signing in.</p>
            </div>
            <Switch id="needs_login" checked={form.needs_login} onCheckedChange={(v) => set("needs_login", v)} />
          </div>
          {form.needs_login && (
            <>
              <Field id="login_url" label="Login URL" error={errors.login_url}>
                <Input id="login_url" value={form.login_url} onChange={(e) => set("login_url", e.target.value)} placeholder="http://localhost:4000/login" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="login_user" label="Test username" error={errors.login_user}>
                  <Input id="login_user" autoComplete="off" value={form.login_user} onChange={(e) => set("login_user", e.target.value)} placeholder="admin@school.test" />
                </Field>
                <Field id="password" label="Test password" hint="Stored encrypted in Vault. Never shown again or logged." error={errors.password}>
                  <Input id="password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} />
                </Field>
              </div>
            </>
          )}
        </Section>

        <Section title="What to test">
          <Field
            id="requirements_md"
            label="Requirements or instructions"
            hint="A numbered requirements list, or plain instructions such as the example. Both work."
            error={errors.requirements_md}
          >
            <Textarea
              id="requirements_md"
              rows={10}
              className="font-mono text-xs"
              value={form.requirements_md}
              onChange={(e) => set("requirements_md", e.target.value)}
              placeholder={"R1. An admin can sign in…\nR2. …\n\nor\n\nTest the search: search for \"laptop\" and check that results appear.\nCheck that the contact form rejects an email without @."}
            />
          </Field>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <Upload className="size-4" /> Upload .md or .txt
            <input type="file" accept=".md,.txt,.markdown,text/markdown,text/plain" className="sr-only" onChange={onUpload} />
          </label>
        </Section>

        <Section title="Scope and safety">
          <Field id="allowed_paths" label="Allowed paths" hint="Press Enter to add. Empty = the whole app on this origin." error={errors.allowed_paths}>
            <ChipsInput id="allowed_paths" value={form.allowed_paths} onChange={(v) => set("allowed_paths", v)} placeholder="/schools" />
          </Field>
          <Field id="blocked_words" label="Blocked words" hint="The agent never clicks anything whose text contains these words." error={errors.blocked_words}>
            <ChipsInput id="blocked_words" value={form.blocked_words} onChange={(v) => set("blocked_words", v)} placeholder="Delete" />
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-border p-4">
            <div>
              <Label htmlFor="jira_auto_create">Create Jira tickets automatically</Label>
              <p className="mt-1 text-xs text-muted-foreground">Off: tickets are saved as drafts for you to approve and send.</p>
            </div>
            <Switch id="jira_auto_create" checked={form.jira_auto_create} onCheckedChange={(v) => set("jira_auto_create", v)} />
          </div>
        </Section>

        <div className="flex gap-3">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Loader2 className="size-4 animate-spin" />} Create project
          </Button>
          <Button type="button" variant="ghost" asChild>
            <Link to="/projects">Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="text-sm font-semibold">{title}</legend>
      {hint && <p className="-mt-2 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="space-y-2" data-invalid={error ? true : undefined}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
