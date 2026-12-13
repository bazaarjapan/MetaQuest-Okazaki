import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
	accountId: "91bd93d7263b9929ef1c4db622a75979",
	worker: {
		name: "okazaki-school-xr",
		compatibilityDate: "2026-09-29",
		entrypoint: "worker/index.mjs",
		workersDev: true,
		assets: {
			notFoundHandling: "404-page",
			runWorkerFirst: [
				"/api/*",
			],
		},
		domains: [
			"metaquest001.gigach.net",
		],
		env: {
			SINGLE_CLASSROOM: bindings.text("true"),
			APP_ORIGIN: bindings.text("https://metaquest001.gigach.net"),
			GOOGLE_CLIENT_ID: bindings.text("995759572361-9ogma8658lvf8usle2o3ut47d8a1agjf.apps.googleusercontent.com"),
			DB: bindings.d1({
				name: "okazaki-school-worlds",
				id: "a6dae057-d386-42a8-b37e-1298ee4656e5",
			}),
			STL_BUCKET: bindings.r2({
				name: "okazaki-school-assets",
			}),
			// Worker and local classroom fixtures both use env.SCHOOL_ROOMS.
			SCHOOL_ROOMS: bindings.durableObject({
				worker: "okazaki-school-xr",
				exportName: "SchoolRoom",
			}),
			ASSETS: bindings.assets(),
		},
		exports: {
			SchoolRoom: exports.durableObject({
				storage: "sqlite",
			}),
		},
	},
});
