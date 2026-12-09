import { world, system, Player } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

const CONFIG_KEY = "yem_model";
const MODEL_DEF_PREFIX = "yem_model_def:";
const DUMMY_TAG = "yem_dummy";
const DUMMY_ID = "yesteve:custom_model_dummy";

const DEFAULT_CONFIG = {
  scale: 1,
  weight: "normal",
  armLength: "normal",
  primaryColor: "default",
  secondaryColor: "default",
  glow: false,
  realTime: false,
  playerModel: "steve",
  animations: { idle: true, walk: true, jump: false, sneak: false, sit: false, dance: false }
};

const BUILT_IN_MODELS = ["steve", "alex", "zombie", "skeleton", "creeper", "spider"];

function readConfig(player) {
  const raw = player.getDynamicProperty(CONFIG_KEY);
  if (typeof raw === "string" && raw.length > 0) {
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        animations: { ...DEFAULT_CONFIG.animations, ...(parsed.animations || {}) }
      };
    } catch (e) {
      return { ...DEFAULT_CONFIG };
    }
  }
  return { ...DEFAULT_CONFIG };
}

function writeConfig(player, config) {
  player.setDynamicProperty(CONFIG_KEY, JSON.stringify(config));
  player.nameTag = modelDisplayName(config.playerModel);
  applyScale(player, config.scale);
}

function applyScale(player, scale) {
  try {
    player.scale = scale;
  } catch (e) {
    // engine without player scale support
  }
}

function modelDisplayName(id) {
  const name = id.split(":").pop();
  return name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, " ");
}

function allModelIds() {
  const custom = [];
  for (const id of world.getDynamicPropertyIds()) {
    if (id.startsWith(MODEL_DEF_PREFIX)) custom.push(id.slice(MODEL_DEF_PREFIX.length));
  }
  return [...BUILT_IN_MODELS, ...custom];
}

/** Real-time clock readout, leaves world time alone */
system.runInterval(() => {
  const day = world.getTimeOfDay();
  const hours = Math.floor(((day / 1000) + 6) % 24);
  const minutes = Math.floor(((day % 1000) / 1000) * 60);
  const clock = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  for (const player of world.getAllPlayers()) {
    const config = readConfig(player);
    if (config.realTime) {
      player.onScreenDisplay.setActionBar(`Model clock: ${clock}`);
    }
  }
}, 40);

function playAnimation(player, animation) {
  const config = readConfig(player);
  if (!config.animations[animation]) return;
  player.setDynamicProperty("yem_last_animation", animation);
}

system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    if (player.isJumping) playAnimation(player, "jump");
    else if (player.isSprinting) playAnimation(player, "walk");
    else if (player.isSneaking) playAnimation(player, "sneak");
    else playAnimation(player, "idle");
  }
}, 10);

/** Dummy entity: spawn previews of a chosen model */
world.afterEvents.entitySpawn.subscribe((event) => {
  const entity = event.entity;
  if (entity.typeId === DUMMY_ID) {
    entity.addTag(DUMMY_TAG);
    entity.setDynamicProperty("yem_dummy_model", "steve");
  }
});

function spawnDummy(player, modelId) {
  const loc = player.location;
  try {
    player.dimension.spawnEntity(DUMMY_ID, loc);
    player.sendMessage(`Spawned model dummy preview: ${modelDisplayName(modelId)}`);
  } catch (e) {
    player.sendMessage("Could not spawn the dummy here.");
  }
}

function applyDummyModel(dummy, modelId) {
  dummy.setDynamicProperty("yem_dummy_model", modelId);
  dummy.nameTag = modelDisplayName(modelId);
}

/** Menus */
async function openMainMenu(player) {
  const form = new ActionFormData()
    .title("Yes Esteve Model")
    .body("Choose a category")
    .button("Model Selection")
    .button("Model Customization")
    .button("Animations")
    .button("Spawn Model Dummy")
    .button("Reset Config");
  const response = await form.show(player);
  if (response.canceled) return;
  switch (response.selection) {
    case 0: openModelSelection(player); break;
    case 1: openCustomization(player); break;
    case 2: openAnimations(player); break;
    case 3: openDummyMenu(player); break;
    case 4: {
      writeConfig(player, { ...DEFAULT_CONFIG, animations: { ...DEFAULT_CONFIG.animations } });
      player.sendMessage("Config reset to defaults.");
      break;
    }
  }
}

async function openModelSelection(player) {
  const ids = allModelIds();
  const form = new ActionFormData().title("Model Selection").body("Pick a player model");
  for (const id of ids) form.button(modelDisplayName(id));
  const response = await form.show(player);
  if (response.canceled) return;
  const config = readConfig(player);
  config.playerModel = ids[response.selection];
  writeConfig(player, config);
  player.sendMessage(`Player model set to ${modelDisplayName(config.playerModel)}.`);
}

async function openCustomization(player) {
  const config = readConfig(player);
  const form = new ModalFormData().title("Model Customization");
  form.slider("Scale", 0.5, 2, 0.05, config.scale);
  form.dropdown("Body weight", ["Thin", "Normal", "Heavy"], { thin: 0, normal: 1, heavy: 2 }[config.weight] ?? 1);
  form.dropdown("Arm length", ["Short", "Normal", "Long"], { short: 0, normal: 1, long: 2 }[config.armLength] ?? 1);
  const colors = ["default", "red", "green", "blue", "yellow", "purple"];
  form.dropdown("Primary color", ["Default", "Red", "Green", "Blue", "Yellow", "Purple"], Math.max(0, colors.indexOf(config.primaryColor)));
  form.dropdown("Secondary color", ["Default", "Red", "Green", "Blue", "Yellow", "Purple"], Math.max(0, colors.indexOf(config.secondaryColor)));
  form.toggle("Glow layer", config.glow);
  form.toggle("Real time clock", config.realTime);
  const response = await form.show(player);
  if (response.canceled) return;
  const [scale, weight, armLength, primary, secondary, glow, realTime] = response.formValues;
  const weights = ["thin", "normal", "heavy"];
  const arms = ["short", "normal", "long"];
  config.scale = Number(scale);
  config.weight = weights[weight];
  config.armLength = arms[armLength];
  config.primaryColor = colors[primary];
  config.secondaryColor = colors[secondary];
  config.glow = glow === true;
  config.realTime = realTime === true;
  writeConfig(player, config);
  player.sendMessage("Model customization saved.");
}

async function openAnimations(player) {
  const config = readConfig(player);
  const form = new ModalFormData().title("Animations");
  form.toggle("Idle", config.animations.idle);
  form.toggle("Walk", config.animations.walk);
  form.toggle("Jump", config.animations.jump);
  form.toggle("Sneak", config.animations.sneak);
  form.toggle("Sit", config.animations.sit);
  form.toggle("Dance", config.animations.dance);
  const response = await form.show(player);
  if (response.canceled) return;
  const [idle, walk, jump, sneak, sit, dance] = response.formValues;
  config.animations = { idle, walk, jump, sneak, sit, dance };
  writeConfig(player, config);
  player.sendMessage("Animation toggles saved.");
}

async function openDummyMenu(player) {
  const ids = allModelIds();
  const form = new ActionFormData().title("Spawn Model Dummy").body("Preview a model in the world");
  for (const id of ids) form.button(modelDisplayName(id));
  const response = await form.show(player);
  if (response.canceled) return;
  const chosen = ids[response.selection];
  spawnDummy(player, chosen);
  const after = player.dimension.getEntities({ type: DUMMY_ID, closest: 1, location: player.location, maxDistance: 4 });
  for (const dummy of after) {
    applyDummyModel(dummy, chosen);
  }
}

/** Commands: /scriptevent yesteve:menu, /scriptevent yesteve:reload, /scriptevent yesteve:dummy */
system.afterEvents.scriptEventReceive.subscribe((event) => {
  const player = event.sourceEntity;
  if (!(player instanceof Player)) return;
  if (event.id === "yesteve:menu") {
    system.run(() => openMainMenu(player));
  } else if (event.id === "yesteve:reload") {
    player.sendMessage("Model packs: " + allModelIds().join(", "));
  } else if (event.id === "yesteve:dummy") {
    system.run(() => openDummyMenu(player));
  }
});

world.beforeEvents.itemUse.subscribe((event) => {
  if (event.itemStack.typeId === "minecraft:paper") {
    const player = event.source;
    system.run(() => openMainMenu(player));
  }
});

world.afterEvents.playerSpawn.subscribe((event) => {
  if (!event.initialSpawn) return;
  const player = event.player;
  if (player.getDynamicProperty(CONFIG_KEY) === undefined) {
    writeConfig(player, { ...DEFAULT_CONFIG, animations: { ...DEFAULT_CONFIG.animations } });
  }
  player.sendMessage("Yes Esteve Model loaded. Use /scriptevent yesteve:menu or hold paper to open the menu.");
});
