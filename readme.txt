=== Multilingual Publishing Check ===
Contributors: lwitsolutions
Tags: multilingual, translation, polylang, hreflang, language
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 0.3.2
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Find missing and unpublished translations and links to the wrong language on Polylang sites. Relink lost translations after confirmation.

== Description ==

On a multilingual site, gaps are easy to miss: an article is live in English while its German version is still a draft,
a translation exists but was never linked to its original, or a Polish article links to the English version of a
page although a Polish translation is published.

Multilingual Publishing Check finds these cases for sites that use Polylang (free or Pro). Open Tools > Translation
Check, choose a content type and scan it in batches. Each finding has an edit link.

The scan reports:

* Published content without a linked translation in one or more site languages.
* Translations that are still a draft, pending review, scheduled, private or in the trash while another language is published. Scheduled translations show their date.
* Content without any language.
* Links in the content that point to another language version although a translation in the item's own language is published.

For a missing translation, the report suggests up to three existing items in that language: same content type, dated
within seven days of the published version, not yet linked to a translation in any of the group's languages. Items with
the same featured image or the same number in the title rank higher. After you click "Link as translation" and confirm,
the plugin links both items through Polylang's own function. This is the only change the plugin can make; the scan
itself only reads.

= Scope and limits =

* Saved content of the selected type, including drafts, scheduled, pending and private items the administrator can edit.
* Links are resolved on this site with WordPress's own URL matching. No URL is requested. Menus, widgets, shortcodes and dynamic blocks are not rendered.
* Each batch inspects up to 10 items and at most 100 links per item; an item with more links is reported as partly checked.
* Taxonomy terms (categories, tags) and strings are not checked.
* WPML and other multilingual plugins are not supported.

= Privacy =

No external requests, telemetry, cookies, visitor tracking or remote libraries. No report, setting or scheduled task is
stored. Reports are returned to the requesting administrator's browser only.

== Installation ==

1. Install and activate Polylang and set up at least two languages.
2. Upload the multilingual-publishing-check folder to wp-content/plugins, or install the ZIP, and activate it.
3. Open Tools > Translation Check as an administrator, choose a content type and start the scan.

== Frequently Asked Questions ==

= Does the scan change anything? =

No. Only the "Link as translation" button changes data, and only after you confirm it in a dialog. It adds the suggested item to the
translation group, exactly as the Polylang box in the editor would.

= How do I undo a link? =

Open either item in the editor and remove the translation in the Polylang box (languages panel).

= Why is a page without translation reported? =

The report cannot know whether content is meant to exist in one language only. Treat each finding as a prompt to review.

= Does it work without Polylang? =

The plugin activates, but the tools screen only shows a notice until Polylang (free or Pro) is active. It does not
declare Polylang as a required plugin, because WordPress would then not accept Polylang Pro, which has its own slug.

= What does uninstalling remove? =

The plugin stores nothing. Removing the plugin files is sufficient. Translation links you created stay, because they
belong to Polylang.

== Screenshots ==

1. Tools > Translation Check: an unpublished translation, a scheduled translation with its date, content without a language, and suggestions for lost translations with the reasons for each suggestion.
2. Links that point to another language although a translation in the item's own language is published, with the address of that translation.

== Changelog ==

= 0.3.2 =
* The confirmation dialog "Link as translation" fits narrow screens; it was wider than the screen on phones.
* The icons in "Start / restart scan", "Next batch" and the suggestion buttons sit on the text line.
* The note below the results table has some space to the table.

= 0.3.1 =
* After the last batch the summary reads "All findings" instead of "Findings so far".

= 0.3.0 =
* "Scan all items" runs batch after batch into one list, with a progress bar of the items inspected and a Stop button; a scan without findings ends with a short confirmation.
* New overview "Translations per language": for each language a bar with the translation groups that are published, not yet published or missing there.
* The finding counters filter the list by kind, and a search field marks its hits (press "/" to search, Escape clears it).
* Links to the wrong language show the address in the content next to the translation to use, with its address and a button that copies it.
* Suggested translations show their score as a six-part meter, and each reason its points.
* No change to what is read or changed; the scan response carries the counts per language, the number of items and the link address in addition.

= 0.2.0 =
* Each finding has a badge for its kind; a legend above the scan explains the kinds, the scope is folded into a details section.
* Rows show the state of the whole translation group, one language code per site language: published, scheduled, draft or missing.
* Suggested translations are cards with the reasons as a check list and a "strong / likely / possible match" label.
* Wrong-language links name the published translation as a link instead of a bare address.
* Counters of the findings so far, a spinner while a batch loads, an empty state before the first scan and a success state for a batch without findings.
* On phones each row is a card with labels; the confirmation dialog shows both items side by side and keeps the keyboard on its buttons.

= 0.1.1 =
* Linking a translation asks for confirmation in a dialog of the page instead of a browser prompt.

= 0.1.0 =
* First version: translation gaps, unpublished translations, content without language, wrong-language links, and confirmed relinking of lost translations.
