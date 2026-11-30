-- Telegram users the bot has seen. Keyed on the numeric id; usernames can change.
CREATE TABLE tg_users (
  id          bigint PRIMARY KEY,
  username    text,
  first_name  text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tg_users_username_idx ON tg_users (lower(username));

-- Telegram account <-> QIE ID links, proven by a wallet signature.
CREATE TABLE links (
  tg_user_id  bigint PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  address     text NOT NULL,
  -- 'command' = linked via /link, 'claim' = linked while claiming an escrowed payment (growth metric)
  via         text NOT NULL DEFAULT 'command',
  linked_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE link_challenges (
  nonce       text PRIMARY KEY,
  tg_user_id  bigint NOT NULL,
  name        text NOT NULL,
  address     text NOT NULL,
  issued_at   timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  used        boolean NOT NULL DEFAULT false
);

-- Payment cards posted in chats.
CREATE TABLE cards (
  id                 text PRIMARY KEY,
  kind               text NOT NULL CHECK (kind IN ('pay', 'tip', 'split', 'request')),
  ref                text NOT NULL UNIQUE,
  chat_id            bigint NOT NULL,
  chat_title         text,
  message_id         bigint,
  creator_id         bigint NOT NULL,
  creator_name       text NOT NULL,
  token_address      text NOT NULL,
  token_symbol       text NOT NULL,
  token_decimals     int NOT NULL,
  amount             numeric(78, 0) NOT NULL,
  memo               text NOT NULL DEFAULT '',
  -- recipient: a QIE ID name, a Telegram user (linked or not), or a raw address
  recipient_kind     text NOT NULL CHECK (recipient_kind IN ('name', 'user', 'address')),
  recipient_name     text,
  recipient_address  text,
  recipient_user_id  bigint,
  recipient_username text,
  -- 'direct' pays recipient_address via PayRouter.pay; 'escrow' goes to ClaimEscrow via payToHandle
  route              text NOT NULL CHECK (route IN ('direct', 'escrow')),
  recipient_ref      text,
  trust              jsonb,
  status             text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'escrowed', 'claimed', 'refunded', 'cancelled')),
  paid_tx            text,
  paid_by_address    text,
  paid_at            timestamptz,
  deposit_id         bigint,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cards_chat_idx ON cards (chat_id);

CREATE TABLE split_shares (
  card_id          text NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
  username         text NOT NULL,
  user_id          bigint,
  amount           numeric(78, 0) NOT NULL,
  ref              text NOT NULL UNIQUE,
  paid_tx          text,
  paid_by_address  text,
  paid_at          timestamptz,
  PRIMARY KEY (card_id, username)
);

-- Every PaymentRouted event, for metrics and the audit trail.
CREATE TABLE payments (
  tx_hash       text NOT NULL,
  log_index     int NOT NULL,
  block_number  bigint NOT NULL,
  ref           text NOT NULL,
  from_address  text NOT NULL,
  to_address    text NOT NULL,
  token_address text NOT NULL,
  amount        numeric(78, 0) NOT NULL,
  kind          int NOT NULL,
  split_id      text NOT NULL,
  deposit_id    bigint,
  name          text NOT NULL,
  memo          text NOT NULL,
  card_id       text REFERENCES cards (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tx_hash, log_index)
);

CREATE TABLE escrow_deposits (
  deposit_id         bigint PRIMARY KEY,
  card_id            text REFERENCES cards (id),
  recipient_ref      text NOT NULL,
  sender_address     text NOT NULL,
  token_address      text NOT NULL,
  amount             numeric(78, 0) NOT NULL,
  expiry             timestamptz NOT NULL,
  status             text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'claimed', 'refunded')),
  claimed_by         text,
  claimed_tg_user_id bigint,
  settled_tx         text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- Telegram users that recipient refs map to (filled when the card is created).
CREATE TABLE recipient_refs (
  ref        text PRIMARY KEY,
  user_id    bigint,
  username   text
);

CREATE TABLE kv (
  key    text PRIMARY KEY,
  value  text NOT NULL
);

-- Contract logs already handled by the listener (or by an early receipt check), so side effects run once.
CREATE TABLE processed_logs (
  tx_hash    text NOT NULL,
  log_index  int NOT NULL,
  PRIMARY KEY (tx_hash, log_index)
);
