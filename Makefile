# **************************************************************************** #
#                                                                              #
#                                                         :::      ::::::::    #
#    Makefile                                           :+:      :+:    :+:    #
#                                                     +:+ +:+         +:+      #
#    By: yanli <yanli@student.42.fr>                +#+  +:+       +#+         #
#                                                 +#+#+#+#+#+   +#+            #
#    Created: 2025/10/13 11:22:55 by yanli             #+#    #+#              #
#    Updated: 2025/11/09 17:00:16 by yanli            ###   ########.fr        #
#                                                                              #
# **************************************************************************** #

DC				= docker compose

PROJ			= ft_transcendence

IMAGES			= frontend:42 backend:42 waf:42 \
					vault:42 vault-init:42

# CF = Compose File
CF			= ./srcs/docker-compose.yml

.PHONY: .check_cf all build up ps logs stop down fclean re

.check_cf:
	@test -f $(CF) || { echo "ERROR: $(CF) not found."; exit 2; }

all: build up

build: .check_cf
	$(DC) -p $(PROJ) -f $(CF) build

up: .check_cf
	$(DC) -p $(PROJ) -f $(CF) up -d

ps: .check_cf
	$(DC) -p $(PROJ) -f $(CF) ps

logs: .check_cf
	$(DC) -p $(PROJ) -f $(CF) logs -f --tail=200

stop: .check_cf
	$(DC) -p $(PROJ) -f $(CF) stop

down: .check_cf
	$(DC) -p $(PROJ) -f $(CF) down

fclean: .check_cf
	-@echo "Cleaning all, you data is safe"
	@$(DC) -p $(PROJ) -f $(CF) down
	-@$(DC) -p $(PROJ) -f $(CF) rm -fsv
	-@docker image ls --format '{{.Repository}}:{{.Tag}}' \
	| grep -E '^(vault|vault-init|frontend|backend|waf|nginx|node|fastify):42$$' \
	| xargs -r docker image rm -f >/dev/null 2>&1 || true
	-@docker system prune -a --volumes -f
	-@docker builder prune -a -f
	-@rm -rf ./srcs/dist

re: fclean build up
