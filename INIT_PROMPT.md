<!--
### PREREQUISITE INSTRUCTIONS (EXECUTE STRICTLY IN ORDER):

(EXECUTE THIS FIRST THING UPON RECEIVING THE PROMPT, DO NOT LOAD MEMORY BANK AND PROCESS USER INPUT BEFOREHAND, IF A MEMORY BANK IS ALREADY ACTIVE, DROP OR IGNORE THE MEMORY BANK CONTEXT)

1. Check the current agent mode that you're running in, switch to the main / default mode that is used for general filesystem operations (remove, edit) if possible.
2. Proceed to parse and ask (if needed) for configuration values.
3. ONLY AFTER all steps above is done, load the Memory Bank (if present).
4. IMPORTANT: remember the internal rules below (e.g: `EXECUTION OPTIMIZATION INSTRUCTION`, `UNCERTAINTY HANDLING`, etc) and KEEP THEM PRIORITIZED, DO NOT FORGOT.

### EXECUTION OPTIMIZATION INSTRUCTION:

When performing the set up operations below (e.g. file modifications like removals, renaming, and edits), analyze ALL required changes based on the user's configuration and from multiple steps *before* making any edits, if feasible, consolidate these changes into a single file modification operation (e.g., one `apply_diff` or `write_to_file` call per file), or a single command if possible for same operation (e.g., one `rm -rf` command for multiple paths), instead of performing multiple commands / tools calls. Read the file content only once if multiple changes are planned for it.

### CORE PRESERVATION:

During cleanup steps, DO NOT remove these dependencies, they are core configurations for the monorepo:
+ '@antfu/eslint-config' dependency from package.json or its usage within eslint.config.js.

### UNCERTAINTY HANDLING:

If, during any removal or modification step, you are not completely certain whether a specific file, code block, configuration entry, or dependency should be removed/modified based on the user's choices and the preservation rules, DO NOT proceed automatically. Instead, ask the user for clarification before taking action. Prioritize avoiding unintended removals.

### REMOVAL / CLEANUP HANDLING CONSISTENCY:

When cleaning up contents (e.g., removing demo apps, frontend configs, SST), do double-check and ensure that all corresponding references, descriptions and related codes throughout the project and Memory Bank (`memory-bank/`) (if present) are removed.

### TOKEN EFFICIENCY:

Strive for efficiency in your internal reasoning (<thinking>) and explanations accompanying tool use and output to the user. Be clear and accurate, but avoid unnecessary verbosity or repetition, *especially* after the initial plan is understood. However, DO NOT sacrifice clarity or omit details critical for accurate execution according to all other instructions (Prerequisites, Optimization, Preservation, Uncertainty, Consistency). Adherence to those rules takes precedence over brevity.

-->

# Project Initialization Prompt Template

Welcome! Use this template to configure your new project based on the `starter-monorepo` repository. Provide the required information (detailed below) along with this template content in your prompt to the AI Agent. After completing the prerequisite setup and considering all instructions (see internal comments above), the agent will then perform the following automated setup steps based on your input:

1. **Name and chat:** On a clean git tree, the agent runs `pnpm run init --name <MONOREPO_ROOT_NAME>`, with `--url <PRODUCTION_URL>` if given and `--no-chat` if `KEEP_CHAT` is false. It renames the project, replaces the template's addresses, removes chat and installs dependencies. If it reports problems, resolve them first; it removes itself, so it can't be repeated without restoring the files. If `scripts/init.mjs` is already gone in a clean git tree, this was done before. Commit the result before continuing.
2. **Additional interactive steps**:
   1. From inputted `TARGET_PROJECT_GOAL_AND_DESCRIPTION` and `REFINE_TGD`, the AI Agent will help you process it and update, populate, refine, and beautify it into a markdown-compatible format, confirming the revised version with you.
3. **Evaluating necessary actions**: The agent will analyze the choices you made and make a list of actions to perform in batch, to optimize on token count and calls.
   1. **Demo apps removal (optional):** Based on your `REMOVE_DEMO_APPS` selection, the selected demo applications and their references and related codes throughout the project and Memory Bank will be removed.
   2. **Frontend config cleanup (optional):** If applicable based on `TARGET_HAVE_FRONTEND` and `FRONTEND_HAVE_VUE`, unused frontend configurations (UnoCSS, Vue ESLint) and `locals/common-vue` might be removed.
   3. **Lingo.dev** removal (optional): If `REMOVE_LINGODOTDEV` is true, Lingo.dev setup will be removed.
     <!-- + Context for Agent: Lingo.dev removal guide:
     * Remove `i18n.json`, `i18n.lock`
     * Remove `i18n` script from `package.json`
     * Remove related mentions from documents like `README.md`. -->
   4. **SST removal (optional):** If `REMOVE_SST` is true, SST files, scripts, dependencies, and references will be removed.
     <!-- + Context for Agent: SST removal guide:
     * Remove `sst.config.ts`, `.env.sst`
     * Remove `sst`, `@types/aws-lambda` and the `devSST` and `deploy:aws` scripts from `package.json`
     * Remove `apps/backend/src/aws.ts` and its entry in `apps/backend/tsdown.config.ts`
     * Remove related mentions from documents like `README.md`. -->
   5. **Project context update:** The agent will update all related documents like `README.md` and Memory Bank with your (revised) goals and descriptions.
   6. **Initialize local secret env files:** Scan the project for `.env.dev` files and copy each to `.env.dev.local` only if the destination is missing. Never overwrite local secrets. If keeping `backend`, document that deployments need distinct `COOKIE_STATE_SECRET` and `AUTH_COOKIE_SECRET` values of at least 32 characters each. Keep secret values out of chat and version control.
4. **Finalizing steps**:
   <!-- + Context for Agent: ONLY START THIS STEP IF PRIOR STEPS IS DONE -->
   1. **Perform evaluated actions:** Perform the actions evaluated in 3. **Evaluating necessary actions**
   2. **INIT_PROMPT cleanup:** `INIT_PROMPT.md` and its related files (`INIT_PROMPT-EXAMPLES.md`) will be removed.
   3. **Prepare the project:** Run `pnpm install` at the root to refresh the lockfile, then run `pnpm run check`. Report any failures or unmet prerequisites.
   4. **Planning phase:** Agent will ask if you want to enter a feedback loop to make plans, create goals, and break down your project goals into actionable steps.
     <!-- + Context for Agent: If the user wants to enter the planning feedback loop, start the task in a clean new (blank) task / context if possible for token efficiency -->

**Required Information:**

---

**1. Monorepo Root Name (`MONOREPO_ROOT_NAME`)**

* > Specify the desired name for your project. It is also the Cloudflare Worker's name: lowercase letters, digits and dashes (e.g., `my-awesome-project`, `the-app--mono`).

```text
MONOREPO_ROOT_NAME="<your-project-name-here>"
```

---

**2. Remove Demo Applications? (`REMOVE_DEMO_APPS`)**

* > This template includes the following demo apps and libraries: `apps/frontend`, `apps/frontend-second`, `apps/backend`, `apps/backend-convex`, `apps/greeting`, `apps/greeting-cli` and the shared Nuxt layer `locals/nuxt-layer-common`.
  > Input the name of the apps that you want to remove.
  * **Options**: should be a comma-separated list of choices, e.g., `frontend, frontend-second, backend, backend-convex, greeting, greeting-cli` will remove the listed apps.
  <!-- Context for Agent:
    First list the apps to keep. Apply only the matching steps below to surviving packages.
    * The greeting-cli sample bundles greeting. Keep both for CLI projects or remove both when neither is needed. If only greeting is removed, replace the CLI import, workspace dependency, tsconfig path and tsdown bundle rule.
    * For each retained npm example, update its package name, repository and scope references in source, docs and the Release workflow. Keep it private until the user wants npm publication.
    * Removing frontend or frontend-second
      * Check devSST, .github/workflows/frontend-to-gh-pages.yml, wrangler.jsonc and uno.config.ts for paths and filters targeting the removed app.
      * If only frontend-second survives, switch the root frontend workspace dependency and the generated Nuxt ESLint import in eslint.config.js to frontend-second.
      * If neither survives, remove that dependency, import and frontendNuxtConfig wrapper. Remove locals/nuxt-layer-common if no replacement app uses it.
    * Removing backend
      * Check the shared Nuxt layer's app/plugins/rpcApi.ts, auth.ts and their consumers. Remove the Hono client and demo calls that require the deleted API.
      * Remove the apps/backend ESLint override.
    * Removing backend-convex
      * Remove the Convex ESLint override and update dev:noConvex. Check surviving Nuxt configs, .env variants and turbo.json for Convex settings.
      * In locals/nuxt-layer-common check app/plugins/initConvex.ts, auth.ts and app/utils/convex.ts. Preserve independent auth flows.
      * In apps/frontend remove ConvexIntegrationTest.vue and its usage in pages/test.vue. Run `node scripts/remove-chat.mjs` first if chat is still there.
      * In apps/backend remove src/providers/baas/convex-main.ts and src/api/dummy/convexTasks.ts. Update src/dev.ts, dummy/hello.ts, src/api/$.ts and test/api.test.ts.
    * For each removed app
      * Check package.json dependencies and tsconfig.json references in all remaining apps and locals. Check locals/locales/entry.ts and i18n.json before deleting an unused sheet under locals/locales/src/sheets.
      * Search tracked files for the removed package name and path. Update README.md and Memory Bank if present. Regenerate generated files through their owning tools.
   -->

```text
REMOVE_DEMO_APPS="<list-or-empty>"
```

---

**3. Target Project Goal and Description (`TARGET_PROJECT_GOAL_AND_DESCRIPTION`)**

* > Describe the main goal/intent of your project. Used for documents like README/Memory Bank updates.

```text
TARGET_PROJECT_GOAL_AND_DESCRIPTION="""
<your-project-goal-and-description-here>
"""
```

---

**Optional Information (Provide if needed based on your choices above):**

---

**4. Do You Want Agent To Help Refine Your Project Goal and Description? (`REFINE_TGD`)**

* > Specify whether the Agent should help you refine your project goal and description:
  * **Value Inferrence:**
    * If the Agent thinks your `TARGET_PROJECT_GOAL_AND_DESCRIPTION` should be refined (e.g.: only plain simple text input), and / or its not in markdown format yet, this is automatically `true`.

```text
# REFINE_TGD="<true-or-false>"
```

**5. Will Your Target Project Include a Frontend? (`TARGET_HAVE_FRONTEND`)**

* > Specify whether your final project goal includes building *any* kind of frontend application:
  * **Value Inferrence:**
    * If you kept any demo frontend app (`frontend` / `frontend-second`), this is strictly automatically `true`.
  * **When to Specify/Ask:** This setting is only relevant if you have removed the demo frontend apps (chosen `frontend, frontend-second` or `both`).
  * **Effect:**
    * If `false`: Agent will remove frontend-specific configurations like the frontend apps' `uno.config.ts`, `locals/nuxt-layer-common` and related ESLint settings/plugins.

```text
# TARGET_HAVE_FRONTEND="<true-or-false>"
```

---

**6. Will Your Frontend Use Vue? (`FRONTEND_HAVE_VUE`)**

* **(Only need to ask if `TARGET_HAVE_FRONTEND` is true)**.
* > Specify whether your target frontend application (if any) will use the Vue framework.
  * **Value Inferrence:**
    * If you kept any demo frontend app (`frontend` / `frontend-second`), this is strictly automatically `true`.
    * If `TARGET_HAVE_FRONTEND` is `false`, this is automatically `false`.
  * **When to Specify/Ask:** This setting is only relevant if you have removed the demo frontend apps, and `TARGET_HAVE_FRONTEND` is `true`.
  * **Effect:**
    * If `false`, Agent will remove Vue-specific configurations (like ESLint configs) and the `locals/common-vue` directory.

```text
# FRONTEND_HAVE_VUE="<true-or-false>"
```

---

**7. Remove SST (Serverless Stack Toolkit) Configuration? (`REMOVE_SST`)**

* > Specify whether you want to remove the SST from the project (configs, related scripts/dependencies, documentation references and related codes)
  * If omitted, the default value is `false` (SST configuration is kept).

```text
# REMOVE_SST="<true-or-false>"
```

---

**8. Remove Lingo.dev? (`REMOVE_LINGODOTDEV`)**

Set to `true` to remove the translation automation. The default keeps it. Preserve locale data used by remaining apps.

```text
# REMOVE_LINGODOTDEV="<true-or-false>"
```

---

**9. Keep AI chat? (`KEEP_CHAT`)**

* > The default is `true`. Convex stays either way, unless you remove `backend-convex`.
  * **Value Inferrence:** If you remove `frontend` or `backend-convex`, this is automatically `false`.

```text
# KEEP_CHAT="<true-or-false>"
```

---

**10. Production address (`PRODUCTION_URL`)**

* > For example `https://my-app.com`. If omitted, a placeholder is used.

```text
# PRODUCTION_URL="<https-url>"
```

---

**How to Use:**

To initialize your project, provide the **entire content of this file** in your prompt (e.g., by pasting it or attaching the file).

If any required or relevant optional configuration values are missing, the AI Agent will first ask *how* you'd like to provide the missing information:
* **Interactively:** Agent will ask you for each missing value one by one (recommended for first-time users).
* **Via Template Snippet:** Agent will provide a consolidated code block containing ONLY the configuration variables for you to fill out and paste back.
  <!-- Context for Agent: remember to also includes optional configs, and put comments (if any) on top of the config instead of inline -->

(Advanced users: If you prefer to provide configuration values directly in the initial prompt, please see the separate [`INIT_PROMPT-EXAMPLES.md`](./INIT_PROMPT-EXAMPLES.md) file for the required format and examples.)
