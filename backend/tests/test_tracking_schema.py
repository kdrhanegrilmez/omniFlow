import unittest
from datetime import datetime, timezone
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from app.schemas.tracking import ClickEvent, PageViewEvent, TrackingBatch, TrackingEvent


DIMENSIONS = {
    "viewport_width": 1920, "viewport_height": 1080,
    "page_width": 1920, "page_height": 2800,
}
COORDINATES = {**DIMENSIONS, "page_x": 10, "page_y": 20}


class TrackingSchemaTests(unittest.TestCase):
    def payload(self):
        return {
            "tracking_key": uuid4(),
            "visitor_id": uuid4(),
            "session_id": uuid4(),
            "page_view_id": uuid4(),
            "event_id": uuid4(),
            "page_path": "/urunler",
            "occurred_at": datetime.now(timezone.utc),
        }

    def test_valid_page_path_is_preserved_for_each_event_type(self):
        for model, event_type, event_data in (
            (PageViewEvent, "page_view", DIMENSIONS),
            (ClickEvent, "click", COORDINATES),
        ):
            with self.subTest(event_type=event_type):
                event = model(
                    **self.payload(), event_type=event_type, event_data=event_data
                )
                self.assertEqual(event.page_path, "/urunler")
                self.assertEqual(event.model_dump()["page_path"], "/urunler")

    def test_invalid_page_paths_are_rejected(self):
        for path in ("", "urunler", "//example.com", "/urunler?q=1", "/urunler#top"):
            with self.subTest(path=path):
                payload = self.payload()
                payload["page_path"] = path
                with self.assertRaises(ValidationError):
                    ClickEvent(**payload, event_type="click", event_data=COORDINATES)

    def test_event_type_controls_payload_and_rejects_extra_fields(self):
        payload = {**self.payload(), "event_type": "rage_click",
                   "event_data": {**COORDINATES, "click_count": 3, "window_ms": 500}}
        adapter = TypeAdapter(TrackingEvent)
        self.assertEqual(adapter.validate_python(payload).event_data.click_count, 3)
        for key, value in (("click_count", 2), ("window_ms", 1001), ("text", "unexpected")):
            with self.subTest(key=key), self.assertRaises(ValidationError):
                adapter.validate_python({**payload, "event_data": {**payload["event_data"], key: value}})

    def test_batch_validates_project_limit_and_empty_input(self):
        event = {**self.payload(), "event_type": "page_view", "event_data": DIMENSIONS}
        self.assertEqual(len(TrackingBatch(events=[event] * 50).events), 50)
        for events in ([], [event] * 51, [event, {**event, "tracking_key": uuid4()}]):
            with self.assertRaises(ValidationError):
                TrackingBatch(events=events)


if __name__ == "__main__":
    unittest.main()
