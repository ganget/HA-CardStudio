from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig

DOMAIN = "card_studio"
URL = "/card_studio_files/card-studio.js?v=0.6.0"


async def async_setup_entry(hass, entry):
    if not hass.data.get(DOMAIN):
        await hass.http.async_register_static_paths(
            [StaticPathConfig("/card_studio_files", str(Path(__file__).parent / "frontend"), False)]
        )
        frontend.add_extra_js_url(hass, URL)  # makes the card usable on every dashboard
        hass.data[DOMAIN] = True
    await panel_custom.async_register_panel(
        hass, frontend_url_path="card-studio", webcomponent_name="card-studio-panel",
        module_url=URL, sidebar_title="Card Studio", sidebar_icon="mdi:palette-swatch", require_admin=True,
    )
    return True


async def async_unload_entry(hass, entry):
    frontend.async_remove_panel(hass, "card-studio")
    return True
