FROM apify/actor-node:22

COPY --chown=my:my package*.json ./
RUN npm install --omit=dev --audit=false --fund=false

COPY --chown=my:my . ./

CMD npm start --silent
