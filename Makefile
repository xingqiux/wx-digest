VP_DIR     ?= ../voice-pipeline
WEFLOW_DIR ?= $(HOME)/github/WeFlow
LOG_DIR    := /tmp/vp-logs

.PHONY: up down restart status logs test clean-cache help weflow

help:
	@echo "wx-digest 一把梭："
	@echo "  make up           启动 redis(docker) + celery + uvicorn + WeFlow"
	@echo "  make down         停掉上面（WeFlow 也停，想保留就手动开）"
	@echo "  make restart      先 down 再 up"
	@echo "  make status       查看各服务健康状况"
	@echo "  make logs         tail celery + uvicorn + weflow 日志"
	@echo "  make test         跑单元测试"
	@echo "  make clean-cache  清空转写缓存（强制重跑 ASR）"
	@echo ""
	@echo "日常使用："
	@echo "  uv run wxd contacts --keyword 张"
	@echo "  uv run wxd export wxid_xxx --start 20260418 --transcribe --out ~/Desktop/chat.md"

up:
	@mkdir -p $(LOG_DIR)
	@echo "▶ redis (docker)"
	@docker compose up -d
	@echo "▶ celery worker (后台)"
	@pgrep -f "celery.*pipeline" >/dev/null 2>&1 || \
	  ( cd $(VP_DIR) && \
	    VP_PYANNOTE_PYTHON=$(HOME)/ai/pyannote-env/bin/python \
	    VP_LLM_DEFAULT_MODE=fast \
	    nohup uv run celery -A vp.worker.celery_app worker -Q pipeline --loglevel=info \
	    > $(LOG_DIR)/celery.log 2>&1 & )
	@echo "▶ uvicorn :8000 (后台)"
	@pgrep -f "uvicorn vp.service" >/dev/null 2>&1 || \
	  ( cd $(VP_DIR) && nohup uv run uvicorn vp.service.app:app --port 8000 \
	    > $(LOG_DIR)/uvicorn.log 2>&1 & )
	@$(MAKE) --no-print-directory weflow
	@sleep 1
	@$(MAKE) --no-print-directory status

weflow:
	@mkdir -p $(LOG_DIR)
	@if nc -z 127.0.0.1 5031 2>/dev/null; then \
	  echo "✓ WeFlow 已在跑，跳过"; \
	else \
	  echo "▶ WeFlow npm run dev (首次 ~30s，日志: $(LOG_DIR)/weflow.log)"; \
	  cd $(WEFLOW_DIR) && nohup npm run dev > $(LOG_DIR)/weflow.log 2>&1 & \
	  printf "   等 :5031"; \
	  for i in $$(seq 1 45); do \
	    nc -z 127.0.0.1 5031 2>/dev/null && { echo " ✓"; exit 0; }; \
	    printf "."; sleep 2; \
	  done; \
	  echo " ✗ 45s 未就绪，看 $(LOG_DIR)/weflow.log"; \
	fi

down:
	@echo "■ 停 WeFlow / celery / uvicorn"
	-@pkill -f "vite.*WeFlow" 2>/dev/null || true
	-@pkill -f "electron.*WeFlow" 2>/dev/null || true
	-@pkill -f "celery.*pipeline" 2>/dev/null || true
	-@pkill -f "uvicorn vp.service" 2>/dev/null || true
	@echo "■ 停 redis"
	@docker compose down

restart: down up

status:
	@printf "  redis    : " ; ( nc -z 127.0.0.1 6379 2>/dev/null && echo "UP" ) || echo "DOWN"
	@printf "  celery   : " ; ( pgrep -f "celery.*pipeline" >/dev/null 2>&1 && echo "UP" ) || echo "DOWN"
	@printf "  uvicorn  : " ; ( nc -z 127.0.0.1 8000 2>/dev/null && echo "UP" ) || echo "DOWN"
	@printf "  weflow   : " ; ( nc -z 127.0.0.1 5031 2>/dev/null && echo "UP" ) || echo "DOWN (打开 WeFlow 桌面端)"

logs:
	@touch $(LOG_DIR)/celery.log $(LOG_DIR)/uvicorn.log $(LOG_DIR)/weflow.log
	tail -f $(LOG_DIR)/celery.log $(LOG_DIR)/uvicorn.log $(LOG_DIR)/weflow.log

test:
	uv run pytest

clean-cache:
	@rm -f ~/.cache/wx-digest/transcripts.db && echo "✓ 转写缓存已清"
