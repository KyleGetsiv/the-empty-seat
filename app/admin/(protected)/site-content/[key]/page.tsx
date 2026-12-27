import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import Link from "next/link";
import { draftFor } from "@/lib/copy-drafts";
import { editorText } from "@/lib/methodology";

export default async function EditSiteContentPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const { data: row } = await supabaseAdmin
    .from("site_content")
    .select("key, markdown_body, updated_at")
    .eq("key", key)
    .maybeSingle();

  // A key the site shows a draft for may have no row yet (the deep dive
  // drafts, lane 34). The editor opens on the draft and the first save
  // creates the row. Any other unknown key is a 404.
  const draft = draftFor(key);
  if (!row && draft === null) notFound();

  // While the site shows a draft in place of this row's older text, the box
  // holds that draft, so saving publishes what was read and not the old text.
  const editor = row ? editorText(row, draft) : { text: draft as string, isDraft: true };

  async function save(formData: FormData) {
    "use server";
    // Creates the row on the first save of a draft that had none.
    const { error } = await supabaseAdmin
      .from("site_content")
      .upsert({ key, markdown_body: formData.get("markdown_body") as string }, { onConflict: "key" });

    if (error) {
      console.error("[update site_content key]", error);
      throw new Error(`Failed to update site_content row: ${error.message}`);
    }

    revalidatePath("/");
    revalidatePath("/methodology");
    revalidatePath("/methodology/sources");
    revalidatePath("/waymo");
    revalidatePath("/tesla");
    revalidatePath("/zoox");
    revalidatePath("/landscape");
    revalidatePath("/earnings");
    redirect("/admin/site-content");
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/admin/site-content" className="text-sm text-gray-500 hover:text-gray-700">
          Site content
        </Link>
        <span className="text-gray-300">/</span>
        <h1 className="text-2xl font-semibold text-gray-900 font-mono">{key}</h1>
      </div>

      <form action={save} className="flex flex-col gap-4 bg-white border border-gray-200 rounded-lg p-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Content (Markdown)
          </label>
          <textarea
            name="markdown_body"
            rows={16}
            defaultValue={editor.text}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
          />
        </div>
        {editor.isDraft && (
          <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {row
              ? "This is the draft the site is showing now. The text saved in the database is older and is not shown anywhere. Save to make this text yours, with or without edits."
              : "This is the draft the site is showing now. Nothing is saved for this key yet. Save to make this text yours, with or without edits."}
          </p>
        )}
        {row && (
          <p className="text-xs text-gray-400">
            Last updated:{" "}
            {new Date(row.updated_at).toLocaleString("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
        )}
        <div className="flex gap-3 pt-1">
          <button
            type="submit"
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Save
          </button>
          <Link
            href="/admin/site-content"
            className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
