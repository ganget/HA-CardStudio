# Card Studio
## Install
Manual: copy `custom_components/card_studio` into `/config/custom_components/`.
HACS: push this folder to a public GitHub repo (replace OWNER in manifest.json), then HACS > Custom repositories > type Integration.

Restart Home Assistant, then Settings > Devices & services > Add integration > Card Studio. Reload the browser.

## Use
1. Add elements, or import a card from a dashboard (a copy; the original is untouched).
2. Drag to move, drag the corner to resize. Edit in the inspector or the YAML.
3. Pick a view and press Add to dashboard (twice to confirm), or copy the YAML into a Manual card. Back up the dashboard first.
4. Undo: Ctrl+Z. Arrow keys nudge the selected element.

In HTML elements: `{{ sensor.x }}`, `{{ sensor.x.attribute }}`, `data-info="entity.id"`, and `data-service="domain.service" data-data='{"entity_id":"..."}'`.

## Styles and devices
Pick a style in the left panel, adjust it, type a name and press Save style (same name overwrites). A card keeps its own copy, so editing a style does not change cards already made. Device cards are under Add element > Devices.

## Smart features
Main entity: elements with no entity of their own follow it. Custom HTML elements have tap, hold and double-tap actions and a colour when on. Any element can be shown only in a given state (its space stays reserved).

## Layout, lines and thresholds
Select a row or column, then Add element puts items inside it. Move earlier changes order. Flow lines join top-level elements; without a sensor they always flow. Colour by value takes lines such as `20 #ffaa00`; the highest matching value wins.

## Responsive
Sizes follow the card's width: narrow under 400px, medium 400-699px, wide 700px and up. Auto grid fits as many columns as the minimum item width allows. Rows and columns can switch direction, elements can hide per size, and top-level elements stack on narrow cards (can be turned off). Check with the Preview width list.
