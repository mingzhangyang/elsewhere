# Optional landscape artwork

The mountain artwork is shipped separately from the core SDK. It consists of the repository's
`src/assets/valley/*.webp` renders, with their project Blender source file `art/valley.blend` retained
in the source repository. The city is painted by the SDK since the release after 0.3.0, so the earlier
`waterfront` renders are no longer shipped (their Blender source, `art/waterfront.blend`, remains).
See the repository's MIT license. No NASA lunar texture, star data, app UI or third-party artwork
is included in this optional archive.

The 16 images are addressed as `landscapes/valley/<season>-<light>.webp` (mountains). The season is spring, summer, autumn or
winter; the light is day, dusk, dawn or night. The SDK requests the actual variant from the host.
Ridge, sea and city are painted and require no artwork download. The mountains need it only in
`renderIllustration`: `paintIllustrationPanel` without artwork paints a range of the place's own, as
Elsewhere itself does.
