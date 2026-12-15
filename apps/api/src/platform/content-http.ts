import { Hono } from "hono";
import { serveLegacy } from "./http";
import type { Bindings } from "../procedures";
import { requestActions } from "./action";
import { GET as exportCensus } from "@core/platform/http/admin/census";
import { GET as exportMemberEmails } from "@core/platform/http/admin/member-emails";
import { GET as exportTalent } from "@core/platform/http/admin/talent/export";
import { POST as uploadDocument } from "@core/platform/http/documents/server-upload";

const api = new Hono<{ Bindings: Bindings }>();
api.get("/admin/census", (ctx) =>
  serveLegacy(ctx, (request, context) =>
    exportCensus(request, requestActions(context)),
  ),
);
api.get("/admin/member-emails", (ctx) =>
  serveLegacy(ctx, (request, context) =>
    exportMemberEmails(request, requestActions(context)),
  ),
);
api.get("/admin/talent/export", (ctx) =>
  serveLegacy(ctx, (request, context) =>
    exportTalent(request, requestActions(context)),
  ),
);
api.post("/documents/server-upload", (ctx) => serveLegacy(ctx, uploadDocument));
export default api;
