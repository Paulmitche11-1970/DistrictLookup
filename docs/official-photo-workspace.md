# Official photo workspace

RP staff can open `/admin/photos` from the administration hub, using existing RP review access. Agency preview passwords alone do not grant access to this cross-agency workspace.

- The default **By agency** view groups missing photos by agency, largest gaps first. It starts with agencies missing two or more portraits; choose one, two, three or five as the minimum. Each card lists the missing officials with direct photo-editor buttons, a board-photo Google search, the agency website and a link to view its full roster.
- Choose **By person** to search individual cards by official, agency or district. Turn off “Missing photos only” to replace an existing photo. Counts and grouped cards update after saving.
- Each official's card includes a Google search for their name and agency, opening in a separate tab.
- Upload JPG, PNG, GIF or WebP (5 MB / 25 megapixels maximum), paste a public image URL, or paste a copied image into the open editor with Ctrl+V / ⌘V. The Paste image button can also read the clipboard when browser permission is available; keyboard paste remains the fallback. Normal text pasting in the URL field is preserved. GIFs use the first frame. URL imports validate and pin public DNS addresses, revalidate redirects, and enforce time and byte limits.
- Preview the crop beside other board members, adjust position and zoom, then save. The frame follows the agency's shared photo shape. Smaller images are not enlarged; a larger original is preferable for sharpness.
- Saving writes a cropped WebP to agency uploads and updates matching officials in the published content, draft, and shared-preview baseline. This is a photo-only operation: it never publishes an unrelated draft. Custom client photo replacements, changed crops, successors and archived/transition boards are left intact.
- Prepared defaults include the new photo, so a preview reset retains it. All four designs share the same official record.
- Normalized originals are retained privately in the agency's `photo-sources` directory, indexed by `staff_photo_sources`, for subsequent re-cropping. Abandoned imports expire after two days and are removed on the next import. Back up the persistent data directory, including these files and the agency SQLite databases.
- Dated agency review notes distinguish unavailable incoming portraits, generic placeholders and blocked retrieval. The official board/council source is linked on each reviewed agency card.
- Download missing-photo CSV generates a current list from the loaded rosters, including the review date, notes and official source; saved photos leave the missing-photo queue immediately.

Directory and preview-edited status reads open existing databases read-only, without initializing every agency's address index. Individual agency editors apply their migrations when opened.

Validation: security/crop/identity unit tests in `tests/photo-workspace.test.ts`, plus the cold-directory regression in `tests/admin-directory-status.test.ts`; end-to-end checks cover uploads, image URLs, all four layouts, preview resets, unpublished edits, stale-save rejection, cross-agency source isolation, CSV export and mobile layout.
