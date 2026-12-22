# Glossary

Canonical domain terms for `superads` (`Static_Image_ads_generator`). Pure domain language — no implementation details.

## Core concepts

- **Brand Workspace**: An isolated space for one brand (for example `AZADI` or `Safari`). Assets, concepts, copy rules, compliance words, winners, and taste history inside one Brand Workspace never leak into another.
- **Concept**: A plain-language ad idea, angle, hook, or brief submitted by the founder to spark a new batch of creative variants.
- **Campaign Batch**: A grouped set of generated ad variants produced from one Concept (or preset pack) for side-by-side review, selection, and iteration.
- **Template**: A reusable layout blueprint (such as `ladbible-237` or `2-a`) defining named visual slots and default composition rules.
- **Layer Document**: The single editable composition of an ad (background, gradients, insets, text layers with styling and positions, badges, shapes). Both the interactive editor and the final exported image come from this exact document.
- **Asset**: A reusable media file stored in the library (background photo, raw scene, mystery-oil bottle inset, icon, badge graphic) with structured tags describing its scene, mood, angle, text status, and policy clearance.
- **Component**: A reusable visual building block (such as a news badge, red underline bar, circle inset frame, or quote card footer) that can be mixed across templates.
- **Variant**: One specific ad candidate produced inside a Campaign Batch by combining a Template, one or more Assets/Components, and copy. Starts as a Draft.
- **Draft**: An unapproved Variant that may be edited, regenerated, or overwritten safely without risk to a live campaign.
- **Winner**: A Variant explicitly approved by the founder for campaign use or export. Protected from silent overwrites by automated actions.
- **Pinpoint**: A piece of visual feedback anchored to an exact coordinate on an ad image or a specific layer/copy line, optionally paired with quick-edit tags and a short note.
- **Action Job**: A durable, tracked request submitted from the side-chat or batch bar (such as generating variants, applying a pinpoint edit, or rewriting copy). Moves visibly from queued to running to finished or retryable.
- **Taste Log**: The per-brand record of every founder Keep, Kill, Edit, and approval reason, used to steer future generations toward founder taste.
- **Compliance Flag**: A warning or block attached to a Variant when its copy or visual violates brand-separation rules, forbidden claim rules, or formatting rules.
