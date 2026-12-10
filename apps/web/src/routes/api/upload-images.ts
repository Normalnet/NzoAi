import { createServerFileRoute } from "@/lib/server-route";
import { requireOrgRole } from "../../middlewares/auth";
import { getStorageClient, uploadToStorage } from "@/lib/storage";
import { validateImageBuffer } from "../../lib/security/file-validation";
import { v4 as uuidv4 } from "uuid";

export const ServerRoute = createServerFileRoute("/api/upload-images").methods({
  POST: async ({ request }) => {
    try {
      await requireOrgRole(request, ["owner", "admin"]);

      const formData = await request.formData();
      const file = formData.get("file") as File | null;

      if (!file) {
        return new Response(JSON.stringify({ error: "No image file provided" }), { status: 400 });
      }

      // Max 5MB limit
      if (file.size > 5 * 1024 * 1024) {
        return new Response(JSON.stringify({ error: "Image exceeds 5MB limit" }), { status: 400 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const validated = validateImageBuffer(buffer, file.name);
      let publicUrl = "";

      const storageClient = getStorageClient();
      if (storageClient) {
        const key = `images/${uuidv4()}.${validated.extension}`;
        publicUrl = await uploadToStorage(key, buffer, validated.mime);
      } else {
        const base64 = buffer.toString("base64");
        publicUrl = `data:${validated.mime};base64,${base64}`;
      }

      return new Response(
        JSON.stringify({
          success: true,
          url: publicUrl,
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: err.statusCode || 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
});
