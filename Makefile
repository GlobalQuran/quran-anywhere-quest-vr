PORT ?= 8791

.PHONY: start open stop

## Serve the VR reader at http://localhost:$(PORT)  (WebXR needs https or localhost)
start:
	@echo "Global Quran VR → http://localhost:$(PORT)"
	@python3 -m http.server $(PORT)

open:
	@(sleep 1 && open http://localhost:$(PORT)) &
	@$(MAKE) start

stop:
	@lsof -ti tcp:$(PORT) | xargs kill 2>/dev/null || echo "nothing running on $(PORT)"
