import { onRequestGet as __api_turn_ts_onRequestGet } from "C:\\Users\\israe\\Documents\\VitaNova Clinic\\functions\\api\\turn.ts"
import { onRequestOptions as __api_turn_ts_onRequestOptions } from "C:\\Users\\israe\\Documents\\VitaNova Clinic\\functions\\api\\turn.ts"
import { onRequest as ___middleware_ts_onRequest } from "C:\\Users\\israe\\Documents\\VitaNova Clinic\\functions\\_middleware.ts"

export const routes = [
    {
      routePath: "/api/turn",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_turn_ts_onRequestGet],
    },
  {
      routePath: "/api/turn",
      mountPath: "/api",
      method: "OPTIONS",
      middlewares: [],
      modules: [__api_turn_ts_onRequestOptions],
    },
  {
      routePath: "/",
      mountPath: "/",
      method: "",
      middlewares: [___middleware_ts_onRequest],
      modules: [],
    },
  ]