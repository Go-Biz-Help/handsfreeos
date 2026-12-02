# Design Studio on the phone

See a design, share it and change its words (`docs/designstudio.md`, "On the phone"). Starting a design, moving
things about, pictures, pages, templates and downloads stay in the editor on a computer.

| What                                                    | Where                                             |
| ------------------------------------------------------- | ------------------------------------------------- |
| Its row at the top of More                              | `more.tsx`                                        |
| Designs: the list, its small pictures and search        | `designs.tsx`                                     |
| One design: its page, its pages, Share and its words    | `design.tsx`                                      |
| Handing a picture to the phone's share sheet            | `share.ts`                                        |
| What the screens share: where they live, needing signal | `kit.tsx`                                         |
| The routes, behind the add-on's gate                    | `app/app/w/[workspaceId]/(tabs)/(more)/a/design/` |
| What the phone and the worker share, and the words      | `@hfos/core/addons/design/phone` and `…/words`    |
| The worker drawing a page for a phone                   | `apps/worker/src/addons/design/phone.ts`          |

Rules worth knowing:

- **It needs signal.** The phone keeps none of it, and nothing here is added to what syncs.
- **The phone never draws a design.** It shows the picture the worker draws (`design.page.draw`). Don't lay a page
  out here a second way.
- **It changes words and nothing else,** through `design.design.change`, a step for each box. Anything that moves a
  thing belongs to the editor.
- **A screen is a container and a view.** The container (`DesignsScreen`, `DesignScreen`) asks HandsFreeOS and
  acts. The view (`DesignsView`, `DesignView`) only draws, so the tests draw it with no network.
- **Every word a person reads is in core** (`DESIGN_WORDS.phone`), where the Assistant reads the same ones.
