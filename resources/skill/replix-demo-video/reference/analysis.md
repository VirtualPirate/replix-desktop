# analysis.json

Written to `<job.outDir>/analysis.json` at the end of an analyze job. Replix fills in the snapshot
paths, measured targets and timestamps itself; write exactly the fields below.

```jsonc
{
  "productName": "Taskly",                       // from the app title / package.json / README, as users see it
  "summary": "project management for small teams", // lowercase phrase that reads after the name: "Taskly, project management for small teams"
  "framework": "Next.js app",                    // "Next.js app", "Vite + React app", "Remix app", "SvelteKit app", "Vue app", "Rails app"…
  "fileCount": 214,                              // copy job.fileCount
  "hasLogin": false,                             // true when the product has a sign-in screen in front of the app
  "views": [
    {
      "id": "dashboard",                         // kebab-case; views/<id>.html exists
      "name": "Dashboard",                       // what the product calls the screen
      "path": "/",                               // the real route, params as :id
      "line": "Everything your team is working on, in one calm view.", // one sentence a narrator could say over it
      "defaultTarget": "stat-due",               // a data-target in the view: the element a scene should aim at first
      "sourceFiles": ["src/app/page.tsx", "src/components/dashboard/stats.tsx"] // relative to job.projectDir
    }
  ],
  "screens": [                                   // EVERY route/screen found, each mapped to the closest view
    { "id": "dashboard", "name": "Dashboard", "path": "/", "view": "dashboard" },
    { "id": "my-tasks", "name": "My tasks", "path": "/tasks", "view": "dashboard" }
  ],
  "features": [                                  // 5–10 things the product does that a viewer would care about
    { "id": "f-boards", "name": "Kanban boards", "description": "Drag tasks between columns to show progress at a glance.", "screenId": "board" }
  ],
  "workflows": [                                 // 3–8 end-to-end things a user does, with the number of steps
    { "id": "w-create-project", "name": "Create a project", "steps": 4 }
  ],
  "interactions": ["Create a new project", "Drag a card between columns"], // 15–40 short imperatives from real handlers/buttons
  "suggestions": [                               // exactly 4 brief ideas written for THIS product
    { "label": "Full product tour", "seconds": 60, "purpose": "Product tour",
      "prompt": "A full product tour of Taskly for new visitors: dashboard, boards, tasks, the timeline and reports." }
  ],
  "ideas": [                                     // 8–12 ideas for extra scenes; `match` = lowercase words that find them in scene titles/narration
    { "label": "Invite a teammate", "match": ["invite", "teammate"] }
  ]
}
```

## Rules

- **ids** are kebab-case and unique within their list. `screens[].view` is a view id;
  `features[].screenId` is a screen id.
- **views**: at most `job.limits.maxViews`. Pick the distinct screens that best show what the product
  does, in the order a tour would visit them: the home/dashboard, the core working surface (editor,
  board, workspace), the key detail view, the main creation flow (form or dialog open), the payoff
  (results, report, share/export). Skip sign-in, settings, 404, legal and marketing pages unless they
  are the product. Two routes that look the same share one view (`screens[].view`).
  For a screen whose value is a state (a dialog, a result), the view shows that state.
- **line**: product voice, present tense, ≤ 14 words, no hype words ("revolutionary", "seamless").
- **features/workflows/interactions** come from code you read: components, handlers, routes, copy. Never
  list a feature the code doesn't implement. `steps` counts the screens/actions in the real flow.
- **suggestions**: exactly 4, in this order unless the product makes one meaningless:
  1. a full product tour, 60s, purpose "Product tour";
  2. a how-to of the core workflow, 15–30s, purpose "Onboarding";
  3. a punchy launch teaser, 30s, purpose "Launch";
  4. a deep dive on the most distinctive feature, 45s, purpose "Feature update" (or "Sales").
  `seconds` ∈ {15, 30, 45, 60, 90}; `purpose` ∈ {"Product tour", "Onboarding", "Launch", "Feature update", "Sales"}.
  `label` is 2–4 words; `prompt` is one sentence that names real screens/features of this product.
- **ideas**: drawn from features, workflows and screens; labels are 2–5 words, imperative or noun phrase.
- **summary** is lowercase (except proper nouns), no trailing period, ≤ 8 words.

Validate before you finish:

```bash
node <skill dir>/scripts/check.mjs analysis <job.json>
```

It must print `OK`.
