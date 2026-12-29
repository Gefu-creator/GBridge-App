/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as appointments from "../appointments.js";
import type * as auth from "../auth.js";
import type * as billing from "../billing.js";
import type * as catalog from "../catalog.js";
import type * as clinics from "../clinics.js";
import type * as crons from "../crons.js";
import type * as dashboard from "../dashboard.js";
import type * as discounts from "../discounts.js";
import type * as hospital_billing from "../hospital/billing.js";
import type * as hospital_common from "../hospital/common.js";
import type * as hospital_ipd from "../hospital/ipd.js";
import type * as hospital_labs from "../hospital/labs.js";
import type * as hospital_nhis from "../hospital/nhis.js";
import type * as hospital_opd from "../hospital/opd.js";
import type * as hospital_ops from "../hospital/ops.js";
import type * as hospital_pharmacy from "../hospital/pharmacy.js";
import type * as hospital_seed from "../hospital/seed.js";
import type * as http from "../http.js";
import type * as lib_accounts from "../lib/accounts.js";
import type * as lib_billing from "../lib/billing.js";
import type * as lib_catalogSeed from "../lib/catalogSeed.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_hospital from "../lib/hospital.js";
import type * as lib_hospitalServer from "../lib/hospitalServer.js";
import type * as lib_hospitalStats from "../lib/hospitalStats.js";
import type * as lib_pricing from "../lib/pricing.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_server from "../lib/server.js";
import type * as lib_signInThrottle from "../lib/signInThrottle.js";
import type * as lib_snapshots from "../lib/snapshots.js";
import type * as lib_totp from "../lib/totp.js";
import type * as lib_workflows from "../lib/workflows.js";
import type * as messaging from "../messaging.js";
import type * as notifications from "../notifications.js";
import type * as orders from "../orders.js";
import type * as patients from "../patients.js";
import type * as push from "../push.js";
import type * as reports from "../reports.js";
import type * as seed from "../seed.js";
import type * as workflows from "../workflows.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  appointments: typeof appointments;
  auth: typeof auth;
  billing: typeof billing;
  catalog: typeof catalog;
  clinics: typeof clinics;
  crons: typeof crons;
  dashboard: typeof dashboard;
  discounts: typeof discounts;
  "hospital/billing": typeof hospital_billing;
  "hospital/common": typeof hospital_common;
  "hospital/ipd": typeof hospital_ipd;
  "hospital/labs": typeof hospital_labs;
  "hospital/nhis": typeof hospital_nhis;
  "hospital/opd": typeof hospital_opd;
  "hospital/ops": typeof hospital_ops;
  "hospital/pharmacy": typeof hospital_pharmacy;
  "hospital/seed": typeof hospital_seed;
  http: typeof http;
  "lib/accounts": typeof lib_accounts;
  "lib/billing": typeof lib_billing;
  "lib/catalogSeed": typeof lib_catalogSeed;
  "lib/constants": typeof lib_constants;
  "lib/hospital": typeof lib_hospital;
  "lib/hospitalServer": typeof lib_hospitalServer;
  "lib/hospitalStats": typeof lib_hospitalStats;
  "lib/pricing": typeof lib_pricing;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/server": typeof lib_server;
  "lib/signInThrottle": typeof lib_signInThrottle;
  "lib/snapshots": typeof lib_snapshots;
  "lib/totp": typeof lib_totp;
  "lib/workflows": typeof lib_workflows;
  messaging: typeof messaging;
  notifications: typeof notifications;
  orders: typeof orders;
  patients: typeof patients;
  push: typeof push;
  reports: typeof reports;
  seed: typeof seed;
  workflows: typeof workflows;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
