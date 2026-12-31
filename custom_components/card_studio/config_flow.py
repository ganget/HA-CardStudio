from homeassistant import config_entries


class CardStudioFlow(config_entries.ConfigFlow, domain="card_studio"):
    async def async_step_user(self, user_input=None):
        return self.async_create_entry(title="Card Studio", data={})
