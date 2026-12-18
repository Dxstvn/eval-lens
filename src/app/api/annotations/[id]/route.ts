import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase";
import { buildApiResponse, buildErrorResponse } from "@/lib/api-utils";

const uuidSchema = z.string().uuid("Annotation id must be a valid UUID");

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const t0 = performance.now();
  try {
    const { id } = await context.params;
    const validId = uuidSchema.parse(id);

    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from("audit_annotations")
      .delete()
      .eq("id", validId)
      .eq("is_seeded", false)
      .select("id")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) {
      return buildApiResponse(
        {
          error: "Annotation not found or protected as a seeded reference note.",
          code: "NOT_FOUND_OR_PROTECTED",
        },
        { status: 404 }
      );
    }

    const dbMs = performance.now() - t0;
    return buildApiResponse(
      { deleted: true, id: data.id },
      { status: 200, dbMs, cacheControl: "no-store" }
    );
  } catch (err) {
    return buildErrorResponse(err, "Failed to delete annotation");
  }
}
