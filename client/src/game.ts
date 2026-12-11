import { ClientPacket, ClientPacketTypes } from "@shared/PacketTypes";
import { PlayerLocation, GlobalClientLocation, ChatMessage, clamp } from "@shared/Consts"; 
import "babylonjs-gui";
import "@babylonjs/materials/custom/customMaterial";
import "@babylonjs/materials/custom/pbrCustomMaterial";
var ws: WebSocket;
var iframe: HTMLIFrameElement;
var doc: Document = window.document;
//fixed loading times by hosting this file online and importing it when needed

let canvas: HTMLCanvasElement = document.createElement("canvas")
//console.log(canvas)

let engine: BABYLON.Engine;
var boatRoot: BABYLON.TransformNode;
var boatObj: BABYLON.Mesh;
var camera: BABYLON.FreeCamera;
export var gameLoaded: boolean = false
var joinedWithName: boolean;
const chatHistory: ChatMessage[] = []

let BOAT_Y_POSITION: number;
let BOAT_SCALE: BABYLON.Vector3;
let BOAT_STARTING_ROTATION: BABYLON.Vector3;
export function linkWsToGame(frame: HTMLIFrameElement, webSocket: WebSocket){
  ws = webSocket
  iframe = frame
  iframe.addEventListener("load", () => {
    // console.log("iframe loaded")
    doc = (<Window>iframe.contentWindow).document
    const styles = doc.createElement("link")
    styles.rel = "stylesheet"
    styles.type = "text/css"
    styles.href = "./game.css"
    styles.media = "all"
    doc.head.append(styles)
    canvas = <HTMLCanvasElement>doc.body.children[0]
    BOAT_Y_POSITION = 5
    BOAT_SCALE = new BABYLON.Vector3(5,5,5)
    BOAT_STARTING_ROTATION = new BABYLON.Vector3(0, -1.571, 0)
    startGame()
  }, {"once":true})
}

let sceneExplorer: HTMLDivElement
let inspector: HTMLDivElement
function createInspectorToggle() {
  sceneExplorer = <HTMLDivElement>doc.getElementById("scene-explorer-host")
  inspector = <HTMLDivElement>doc.getElementById("inspector-host")
  inspector.style.display = "none"
  sceneExplorer.style.display = "none"
}

export function changeInspectorState(hidden: boolean): boolean{
  if (hidden){
    inspector.style.display = "inherit"
    sceneExplorer.style.display = "inherit";
  }
  else{
    inspector.style.display = "none"
    sceneExplorer.style.display = "none";
  }
  return !hidden
}

var name: string = ""
export function setJoinedWithName(joinName: string){
  joinedWithName = true
  name = joinName
  canvas.focus()
  setInterval(queueClientAction, 10)
}

var ground: BABYLON.GroundMesh
var waterMesh: BABYLON.GroundMesh
function createWaterScene(engine: BABYLON.Engine, canvas: HTMLCanvasElement) {
    var scene: BABYLON.Scene = new BABYLON.Scene(engine);
    //var camera = new BABYLON.ArcRotateCamera("Camera", 3 * Math.PI / 2, 8 * Math.PI / 45, 100, BABYLON.Vector3.Zero(), scene);
    camera = new BABYLON.FreeCamera("Camera", new BABYLON.Vector3(0,0,0), scene);
    //camera.attachControl(canvas, true);
    
    var light = new BABYLON.HemisphericLight("light1", new BABYLON.Vector3(0, 1, .1), scene);
    light.diffuse = new BABYLON.Color3(1, .992, .867)
    light.intensity = 0.4

    var skybox = BABYLON.CreateBox("skyBox", { size: 1e3 }, scene);
    var skyboxMaterial = new BABYLON.StandardMaterial("skyBox", scene);
    skyboxMaterial.backFaceCulling = false;
    skyboxMaterial.reflectionTexture = new BABYLON.CubeTexture("textures/TropicalSunnyDay/", scene);
    skyboxMaterial.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
    skyboxMaterial.diffuseColor = new BABYLON.Color3(0, 0, 0);
    skyboxMaterial.specularColor = new BABYLON.Color3(0, 0, 0);
    skyboxMaterial.disableLighting = true;
    skybox.material = skyboxMaterial;

    var groundMaterial = new BABYLON.StandardMaterial("groundMaterial", scene);
    groundMaterial.diffuseTexture = new BABYLON.Texture("textures/ground.jpg", scene);
    groundMaterial.diffuseTexture.scale(4);
    ground = BABYLON.CreateGround("ground", { width: 512, height: 512, subdivisions: 32}, scene);
    ground.position.y = -1;
    ground.material = groundMaterial;

    waterMesh = BABYLON.CreateGround("waterMesh", { width: 512, height: 512, subdivisions: 32}, scene);
    // @ts-expect-error
    var water = new BABYLON.WaterMaterial("water", scene);
    water.bumpTexture = new BABYLON.Texture("textures/waterbump.png", scene);
    water.windForce = 15;
    water.waveHeight = 0.6;
    water.windDirection = new BABYLON.Vector2(1, 1);
    water.waterColor = new BABYLON.Color3(0.11, 0.3, 0.75);
    water.colorBlendFactor = 0.8;
    water.bumpHeight = 0.1;
    water.waveLength = 0.6;
    water.addToRenderList(skybox);
    water.addToRenderList(ground);
    waterMesh.material = water;

    scene.imageProcessingConfiguration.contrast = 1.2
    scene.imageProcessingConfiguration.exposure = 1.1

    loadBoatMesh(scene, new BABYLON.Vector3(0, BOAT_Y_POSITION, 0))
    return scene;
    // BABYLON.Effect.ShadersStore["customFragmentShader"] = `
    // #ifdef GL_ES
    // precision highp float;
    // #endif

    // // Samplers
    // varying vec2 vUV;
    // uniform sampler2D textureSampler;
    
    // // Parameters
    // uniform vec2 screenSize;
    // uniform float threshold;

    // void main(void) {
    // vec2 texelSize = vec2(1.0 / screenSize.x, 1.0 / screenSize.y);
    // vec4 baseColor = texture2D(textureSampler, vUV);
    
    // // if (baseColor.r < threshold) {
    // gl_FragColor = baseColor;
    // // } else {
    // // gl_FragColor = vec4(0);
    // // }
    // }`;

    // var postProcess = new BABYLON.PostProcess("My custom post process", "custom", ["screenSize", "threshold"], null, 0.25, camera);
    // postProcess.onApply = function(effect) {
    //     effect.setFloat2("screenSize", postProcess.width, postProcess.height);
    //     effect.setFloat("threshold", 0.3);
    // };
}

var chatBox: HTMLInputElement
var chatDisplay: HTMLDivElement 
var newChatPopup: HTMLDivElement
function setupUI(){
  const body = doc.body
  body.style.flexDirection = "row"
  const ui_minimapContainer = doc.createElement("table")
  ui_minimapContainer.id = "minimapContainer"
  ui_minimapContainer.innerHTML = `
  <tr id="minimapTop">
  <td style="display: flex; justify-content: flex-start; align-items: center;">
  <button id="minimapSectorButton"><span id="minimapSectorLabel">A4</span></button>
  <div id="minimapStatusGrid">
    <button class="minimapStatusButton">1</button>
    <button class="minimapStatusButton" style="grid-column-end: 3;">2</button>
    <button class="minimapStatusButton">3</button>
    <button class="minimapStatusButton">4</button>
  </div></td></tr>
  <tr><td style="display: flex;">
      <button id="minimap" tabindex="-1"></button>
  </td></tr>
  `
  body.appendChild(ui_minimapContainer)
  const ui_minimap = <HTMLButtonElement>doc.getElementById("minimap")

  const ui_map = doc.createElement("div")
  ui_map.style.position = "absolute"
  ui_map.style.left = "0px"
  ui_map.style.top = "0px"
  ui_map.style.padding = "0"
  ui_map.style.backgroundColor = "transparent"
  ui_map.style.height = "100vh"
  ui_map.style.width = "100vw"
  body.appendChild(ui_map)
  ui_map.style.backgroundImage = "url(textures/ui/map-bg.png)"
  ui_map.style.backgroundRepeat = "no-repeat"
  ui_map.style.backgroundSize = "98vw 92vh"
  ui_map.style.backgroundAttachment = "fixed"
  ui_map.style.backgroundPosition = "50% 20%"

  const ui_exit_map = doc.createElement("button")
  const exit_map_img = doc.createElement("img")
  exit_map_img.src = "textures/ui/exit-map.png"
  exit_map_img.style.width = "12vw"
  exit_map_img.style.height, ui_exit_map.style.width, ui_exit_map.style.height = "auto"
  ui_exit_map.appendChild(exit_map_img)
  ui_map.style.visibility = "hidden"
  ui_map.appendChild(ui_exit_map)
  ui_exit_map.style.position = "absolute"
  ui_exit_map.style.left = "4vw"
  ui_exit_map.style.bottom = "0px"
  ui_exit_map.style.padding = "0"
  ui_exit_map.style.backgroundColor = "transparent"
  ui_exit_map.style.border = "none"
  ui_map.tabIndex, ui_exit_map.tabIndex, exit_map_img.tabIndex = -1

  ui_minimap.addEventListener("click", () => { toggleMap(ui_minimap, ui_map) })
  ui_exit_map.addEventListener("click", () => { toggleMap(ui_map, ui_minimap); canvas.focus() })

  const ui_chat_table = doc.createElement("table")
  ui_chat_table.innerHTML = `
  <tr style="display: flex; align-items: stretch;">
  <td>
      <input id="chat-box" type="text" placeholder="say somethings">
    </td>
  <td>
    <button id="send-chat">
    Send</button>
  </td>
  </tr>`
  //style="background-image:url('textures/ui/send-chat.png');background-repeat: no-repeat;background-position: top right;background-size: 100% 100%;"
  //style="background-image:url('textures/ui/chatbox.png'); background-repeat: no-repeat; background-position: top right;background-size: 100% 100%;"
  ui_chat_table.style.position = "absolute"
  ui_chat_table.style.right = "0px"
  ui_chat_table.style.bottom = "0px"
  ui_chat_table.style.border = "none"
  ui_chat_table.style.padding = "0"
  ui_chat_table.style.display = "flex"
  ui_chat_table.style.borderSpacing = "2"
  body.appendChild(ui_chat_table)

  const sendChatButton: HTMLButtonElement = <HTMLButtonElement>doc.getElementById("send-chat")
  chatBox = <HTMLInputElement>doc.getElementById("chat-box")
  chatDisplay = doc.createElement("div")
  chatDisplay.id = "chat-display"
  chatDisplay.style.backgroundColor = "antiqueWhite"
  chatDisplay.style.border = "1px solid black"
  chatDisplay.style.position = "absolute"
  chatDisplay.style.display = "flex"
  chatDisplay.style.flexDirection = "column"
  chatDisplay.style.maxHeight = "30vh"
  chatDisplay.style.overflowY = "scroll"
  chatDisplay.style.overflowWrap = "anywhere"
  chatDisplay.style.visibility = "hidden"
  body.appendChild(chatDisplay)
  newChatPopup = document.createElement("div")
  newChatPopup.style.backgroundColor = "antiqueWhite"
  newChatPopup.style.border = "1px solid black"
  newChatPopup.style.overflowY = "auto"
  newChatPopup.style.maxHeight = "stretch"
  newChatPopup.id = "new-chat-popup"
  newChatPopup.style.position = "absolute"
  newChatPopup.style.visibility = "hidden"
  resizeChatDisplay()
  window.addEventListener("resize", () => { resizeChatDisplay() })
  body.appendChild(newChatPopup)

  chatBox.addEventListener("mouseenter", () => {
    chatDisplay.scroll(0, chatDisplay.scrollHeight)
    if (chatHistory.length > 0){
      chatDisplay.style.visibility = "visible"
    }
    else {
      chatDisplay.style.visibility = "hidden"
    }
    newChatPopup.style.visibility = "hidden"
  }, {"capture": true})

  chatDisplay.addEventListener("mouseover", () => {
    chatDisplay.style.visibility = "visible"
    newChatPopup.style.visibility = "hidden"
  }, {"capture": true})

  ui_chat_table.addEventListener("mouseleave", () => {
    chatDisplay.style.visibility = "hidden"
  })

  chatDisplay.addEventListener("mouseout", () => {
    if (document.activeElement != chatBox || document.activeElement != ui_chat_table){
      chatDisplay.style.visibility = "hidden"
    }
  }, {"capture": true})

  sendChatButton.addEventListener("click", () => { sendChat(chatBox.value); chatBox.value = ""; chatBox.focus(); })
  chatBox.addEventListener("keyup", (event) => {
    if (event.key == "Enter"){
      sendChat(chatBox.value); 
      chatBox.value = "";
    }
  }, {"capture": true})
}

var chatDisplayBottom: string
var chatDisplayLeft: string
var chatDisplayWidth: string
function resizeChatDisplay() {
  chatDisplayBottom = (doc.documentElement.clientHeight - chatBox.getBoundingClientRect().top) + "px"
  chatDisplayLeft = chatBox.getBoundingClientRect().left + "px"
  chatDisplayWidth = chatBox.getBoundingClientRect().width + "px"
  chatDisplay.style.width = chatDisplayWidth
  chatDisplay.style.bottom = chatDisplayBottom
  chatDisplay.style.left = chatDisplayLeft
  newChatPopup.style.width = chatDisplayWidth
  newChatPopup.style.bottom = chatDisplayBottom
  newChatPopup.style.left = chatDisplayLeft
}

function updateChatDisplay(name: string, time: string[], message: string) {
  const newMsgHtml = `<p class="chatMessage">
  <span id="name" class="chatName">${name}:</span><span class="chatTime">${time[0]}:${time[1]}</span>
  <br>${message}
  </p>`
  chatDisplay.innerHTML += newMsgHtml
  newChatPopup.innerHTML = newMsgHtml

  if (chatDisplay.style.visibility == "hidden"){
    newChatPopup.style.visibility = "visible"
    //window.clearTimeout()//TODO ???
    setTimeout(() => {
      newChatPopup.innerHTML = ""
      newChatPopup.style.visibility = "hidden"
    }, 2000)
  }
}

function sendChat(msg: string){
  resizeChatDisplay()
  if (msg == "") { return; }
  const message = new ChatMessage(name, msg)
  chatHistory.push(message)
  var hours = (new Date().getHours().toString().length == 1) ? ("0" + new Date().getHours().toString()) : (new Date().getHours().toString())
  var minutes = (new Date().getMinutes().toString().length == 1) ? ("0" + new Date().getMinutes().toString()) : (new Date().getMinutes().toString())
  updateChatDisplay(name, [hours, minutes], msg)
  chatDisplay.scroll(0, chatDisplay.scrollHeight)

  ws.send(JSON.stringify(new ClientPacket(ClientPacketTypes.SEND_CHAT, message)))
}

export function displayInboundChat(message: ChatMessage){
  if (message.name != name){
    chatHistory.push(message)
    updateChatDisplay(message.name, [message.time.hours.toString(), message.time.minutes.toString()], message.msg)
  }
}

function toggleMap(hideElem: HTMLElement, showElem: HTMLElement){
  hideElem.style.visibility = "hidden"
  showElem.style.visibility = "visible"
}

var boatMesh: BABYLON.Mesh
var oceanCamera: BABYLON.FreeCamera; 
var shipCamera: BABYLON.FreeCamera;
var tiller: BABYLON.AbstractMesh;
var mast: BABYLON.AbstractMesh;
var gaff: BABYLON.AbstractMesh;

async function loadBoatMesh(scene: BABYLON.Scene, pos: BABYLON.Vector3){
    //sceneMeshes = (await BABYLON.ImportMeshAsync("textures/sailboat.obj", scene));//"textures/boat-placeholder.obj", scene));
    await BABYLON.AppendSceneAsync("textures/sailboat.glb", scene).then(() => {
      boatMesh = <BABYLON.Mesh> scene.getNodeByName("BOAT");
      // boatMesh.checkCollisions = true
      // console.log(boatMesh.collider)
      // boatMesh.collisionGroup = 1
      // boatMesh.onCollideObservable.add(() => {
      //   console.log("collision")
      //   velocity = 0
      // })
      addPreloadedPlayers();
    })
    
    console.log(scene)
    var woodMat: BABYLON.StandardMaterial;
    woodMat = new BABYLON.StandardMaterial("boatMat")
    woodMat.diffuseColor = new BABYLON.Color3(97/255, 38/255, 0);

    var lightWoodMat: BABYLON.StandardMaterial;
    lightWoodMat = new BABYLON.StandardMaterial("boatMat")
    lightWoodMat.diffuseColor = new BABYLON.Color3(214/255, 151/255, 92/255);

    mast = <BABYLON.AbstractMesh> scene.getNodeByName("mast")
    tiller = <BABYLON.AbstractMesh> scene.getNodeByName("tiller")
    gaff = <BABYLON.AbstractMesh> scene.getMeshByName("gaff")
    boatMesh.material = woodMat
    mast.material = woodMat
    tiller.material = lightWoodMat

    oceanCamera = <BABYLON.FreeCamera> scene.cameras.find((camera) => { return camera.name == "OceanCamera"})
    shipCamera = <BABYLON.FreeCamera> scene.cameras.find((camera) => { return camera.name == "ShipCamera"})
    oceanCamera.parent = (<BABYLON.TransformNode>scene.getNodeByName("ocean-camera-pivot"))
    shipCamera.parent = (<BABYLON.TransformNode>scene.getNodeByName("camera-pivot"))
    shipCamera.target = (<BABYLON.TransformNode>scene.getNodeByName("camera-target")).position
    camera = oceanCamera
    shipCamera.fov = .33
    await loadCompassMesh(scene)
    setupCompassDisplay()
    setupGizmos();

    for (let mesh of scene.meshes){
      if (mesh.name == "gaff" || mesh.name == "boom"){
        mesh.material = woodMat
      }
      if (mesh.name == "bowsprit"){
        mesh.material = woodMat
      }
      if (mesh.name == "cabin"){
        mesh.material = lightWoodMat
      }
    }
    boatMesh.position = pos

    if (boatMesh){
      addBoat(boatMesh, new BABYLON.Vector3(0, BOAT_Y_POSITION, 0), BOAT_STARTING_ROTATION, [oceanCamera, shipCamera]);
    }
    return
}

var compassMesh: BABYLON.Mesh
const COMPASS_MESH_BASE_POSITION = new BABYLON.Vector3(-1.88, 251.93, -0.22)
const COMPASS_MESH_BASE_ROTATION = new BABYLON.Vector3(9.01 * (Math.PI/180), -178.33 * (Math.PI/180), 96.18 * (Math.PI/180))
var compassLoaded: boolean = false
var dial: BABYLON.Mesh
async function loadCompassMesh(scene: BABYLON.Scene){
  await BABYLON.AppendSceneAsync("textures/compass.glb", scene).then(() => {
    if (!compassLoaded){
      compassMesh = <BABYLON.Mesh> scene.meshes.find((mesh) => { return mesh.name == "Compass"; });
      dial = <BABYLON.Mesh>scene.getNodeById("Dial")
      const compassAnchor = <BABYLON.TransformNode> scene.getNodeByName("compass-anchor");
      compassAnchor.position = COMPASS_MESH_BASE_POSITION
      compassMesh.parent = compassAnchor
      compassMesh.position = new BABYLON.Vector3(7.85,167.2,2.33)
      compassMesh.rotation = COMPASS_MESH_BASE_ROTATION
      const compassTexture = (<BABYLON.Texture>(<BABYLON.PBRMaterial>compassMesh.material).albedoTexture)
      compassTexture.uOffset = .008
      compassTexture.vOffset = -.01
      compassTexture.vScale = 1.03
      const dialTexture = (<BABYLON.Texture>(<BABYLON.PBRMaterial>dial.material).albedoTexture)
      dialTexture.uAng = 16.8 * (Math.PI/180)
      dialTexture.uOffset = 2.0
      dialTexture.vOffset = -0.16
      compassLoaded = true
    }
  })
}

function addBoat(mesh: BABYLON.Mesh, pos: BABYLON.Vector3, rotation: BABYLON.Vector3, cameras?: BABYLON.FreeCamera[]){
  boatRoot = new BABYLON.TransformNode("boatTransform");
  boatObj = mesh
  //console.log(mesh)
  if (cameras){
    oceanCamera.position = (<BABYLON.TransformNode>oceanCamera.parent).position
    oceanCamera.target = (<BABYLON.TransformNode> scene.getNodeByName("camera-target")).position
    oceanCamera.fov = .386
    scene.activeCamera = oceanCamera
  }

  boatObj.parent = boatRoot
  boatRoot.position = pos
  boatObj.rotation = rotation
  return boatRoot;
}

class LoadedPlayer {
  name
  mesh
  constructor(name: string, mesh: BABYLON.InstancedMesh){
    this.name = name
    this.mesh = mesh
  }
}
const preloadedPlayers: GlobalClientLocation[] = []
const loadedPlayers: LoadedPlayer[] = []
export function addOtherBoat(data: GlobalClientLocation){
  if (!boatMesh) { preloadedPlayers.push(data); return;}
  if (loadedPlayers.find((loadedPlayer) => {return loadedPlayer.name == data.name}) === undefined){
    //TODO instance of different mesh depending on ship type
    const mesh: BABYLON.InstancedMesh = boatMesh.createInstance(`${data.name}BoatInstance`)
    mesh.position = new BABYLON.Vector3(data.position[0], BOAT_Y_POSITION, data.position[1])
    mesh.rotation = new BABYLON.Vector3(0, data.angle, 0)
    mesh.parent = null
    loadedPlayers.push(new LoadedPlayer(data.name, mesh))
    scene.addMesh(mesh)
  }
}

function addPreloadedPlayers(){
  for (let player of preloadedPlayers){
    addOtherBoat(player)
  }
  preloadedPlayers.splice(0)
}

export function updateExistingPlayerLocation(data: GlobalClientLocation){
  const player = loadedPlayers.find((loadedPlayer) => {return loadedPlayer.name == data.name})
  //console.log("players: ", loadedPlayers)
  if (player){
    player.mesh.position = new BABYLON.Vector3(data.position[0], BOAT_Y_POSITION, data.position[1])
    player.mesh.rotation = new BABYLON.Vector3(0,data.angle,0)
    console.log(`${player.name} moved to ${player.mesh.position}`)
  }
  else{
    addOtherBoat(data)
  }
}

export function removePlayerShipOnLeave(name: string){
  let result = loadedPlayers.find((player) => {return name == player.name})
  console.log(result)
  if (gameLoaded && result){
    console.log("mesh removed")
    scene.removeMesh(result.mesh, true)
    result.mesh.dispose()
    loadedPlayers.splice(loadedPlayers.indexOf(result),1)
  }
}

//https://stackoverflow.com/questions/251420/invoking-javascript-code-in-an-iframe-from-the-parent-page
//https://www.reddit.com/r/javascript/comments/657ma6/attempting_to_call_parent_function_from_iframe_is/
var scene: BABYLON.Scene;
function startGame(){
  console.log("start game")

  let rendered = false
  while (!rendered) {
    if (ws.readyState == ws.OPEN){
      rendered = true
      renderScene()
      return
    }
  }
}

class LoadingScreen implements BABYLON.ILoadingScreen {
  loadingUIBackgroundColor: string = "#20648C"
  loadingUIText: string = "Scene is loading..."
  div: HTMLDivElement = <HTMLDivElement>doc.getElementById("loading")

  displayLoadingUI() { this.div.textContent = this.loadingUIText; this.div.style.backgroundColor = this.loadingUIBackgroundColor; }
  hideLoadingUI() { this.div.style.display = "none"; }
}

function createLoadingScreenHTML(): HTMLDivElement{
  const div = document.createElement("div")
  div.style.width = "100%"
  div.style.height = "100%"
  div.style.position = "absolute"
  div.style.top = "0"
  div.style.textAlign = "center"
  div.style.color = "white"
  div.style.fontSize = "60px"
  div.style.fontFamily = "cursive"
  div.style.fontWeight = "bold"
  div.style.zIndex = "99"
  div.id = "loading"
  return div
}

function renderScene(){
  doc.body.append(createLoadingScreenHTML())
  engine = new BABYLON.Engine(canvas, true); //,{ preserveDrawingBuffer: true, stencil: true });
  engine.loadingScreen = new LoadingScreen()
  engine.displayLoadingUI()
  
  let createScene = createWaterScene;// || mod.default;
  // if (!createScene && mod.Playground?.CreateScene) createScene = (e,c)=>mod.Playground.CreateScene(e,c);
  if (!createScene) throw new Error('No createScene() export found.');

  //console.log("made here")
  scene = createWaterScene(engine, canvas);
  engine.runRenderLoop(() => scene.render());
  scene.afterRender = () => {
    gameLoaded = true;
    addEventListener('resize', () => { if(engine) { engine.resize() } });
    scene.debugLayer.show().then(() => {
      createInspectorToggle()
      engine.hideLoadingUI()
    })
    joinedWithName = false
    addKeyListeners()
    setupUI()
    resizeChatDisplay()
    scene.afterRender = null
  }

  scene.onNewMeshAddedObservable.add(() => {
    let mesh = scene.meshes.find(( mesh ) => { return mesh.name == "__root__";} )
    if (mesh){
      if (mesh.getChildren()){
        for (let child of mesh.getChildren()){
          child.parent = null
        }
      }
      mesh.dispose()
    }
  })
  // //this stopped it from rendering
  // if (typeof createWaterScene === 'function') {
  //   try { engine = await createWaterScene; } catch {}
  // }
}

var shipView = false
function changeShipView(){
  if (shipView){
    scene.activeCamera = oceanCamera
    tillerRotationGizmo.attachedMesh = null
    mastRotationGizmo.attachedMesh = null
    gaffMovementGizmo.attachedMesh = null
    gaffRotationGizmo.attachedMesh = null
    shipView = false
  }
  else{
    scene.activeCamera = shipCamera
    tillerRotationGizmo.attachedMesh = tiller
    mastRotationGizmo.attachedMesh = mast
    gaffMovementGizmo.attachedMesh = gaff
    gaffRotationGizmo.attachedMesh = gaff
    shipView = true
  }
}

var tillerRotationGizmo: BABYLON.PlaneRotationGizmo;
var mastRotationGizmo: BABYLON.PlaneRotationGizmo;
var gaffMovementGizmo: BABYLON.AxisDragGizmo;
var gaffRotationGizmo: BABYLON.PlaneRotationGizmo;
//var compassManager: BABYLON.GizmoManager;
const TILLER_MAX_ROTATION = 25
function setupGizmos(){
  var utilLayer = new BABYLON.UtilityLayerRenderer(scene);
  tiller.behaviors.splice(0)
  mast.behaviors.splice(0)
  gaff.behaviors.splice(0)
  const dragbehavior = new BABYLON.PointerDragBehavior
  dragbehavior.enabled = false
  tiller.addBehavior(dragbehavior)
  mast.addBehavior(dragbehavior)
  gaff.addBehavior(dragbehavior)
  
  tillerRotationGizmo = new BABYLON.PlaneRotationGizmo(new BABYLON.Vector3(0,1,0), BABYLON.Color3.Yellow(), utilLayer, undefined, undefined, false, 3, BABYLON.Color3.Teal())
  tillerRotationGizmo.attachedMesh = null
  tillerRotationGizmo.updateGizmoRotationToMatchAttachedMesh = true;
  tillerRotationGizmo.updateGizmoPositionToMatchAttachedMesh = true;
  tillerRotationGizmo.scaleRatio = .3
  tillerRotationGizmo.sensitivity = .5
  tillerRotationGizmo.dragBehavior.onDragObservable.add((e) => {
    let y = (tiller.rotationQuaternion ? tiller.rotationQuaternion.y : tiller.rotation.y) * (180/Math.PI)
    let factor = Math.round(tiller.scaling.x * 100)/100
    tiller.scaling = new BABYLON.Vector3(factor, factor, factor)
    const gizmoResult = rotateGizmo(y, TILLER_MAX_ROTATION, (tiller.rotationQuaternion ? tiller.rotationQuaternion : undefined));
    if (gizmoResult.boundsHit){
      tillerRotationGizmo.dragBehavior.releaseDrag()
    }
    switch (gizmoResult.type){
      case RotationType.QUATERNION_ROT:
        (<BABYLON.Quaternion>tiller.rotationQuaternion).y = gizmoResult.finalAngle
        break;
      case RotationType.EULER_ROT:
        tiller.rotation.y = gizmoResult.finalAngle
        break;
    }
    //console.log(y)
  });

  mastRotationGizmo = new BABYLON.PlaneRotationGizmo(new BABYLON.Vector3(0,1,0), BABYLON.Color3.Yellow(), utilLayer, undefined, undefined, false, 3, BABYLON.Color3.Teal())
  mastRotationGizmo.attachedMesh = null
  mastRotationGizmo.updateGizmoRotationToMatchAttachedMesh = true;
  mastRotationGizmo.updateGizmoPositionToMatchAttachedMesh = true;
  mastRotationGizmo.scaleRatio = .25
  mastRotationGizmo.sensitivity = .5
  mastRotationGizmo.dragBehavior.onDragObservable.add((e) => {
    let y = (mast.rotationQuaternion ? mast.rotationQuaternion.y : mast.rotation.y) * (180/Math.PI)
    mast.scaling = new BABYLON.Vector3(Math.round(mast.scaling.x * 100)/100, Math.round(mast.scaling.y * 100)/100, Math.round(mast.scaling.z * 100)/100)
    const gizmoResult = rotateGizmo(y, 35, (mast.rotationQuaternion ? mast.rotationQuaternion : undefined));
    if (gizmoResult.boundsHit){
      mastRotationGizmo.dragBehavior.releaseDrag()
    }
    switch (gizmoResult.type){
      case RotationType.QUATERNION_ROT:
        (<BABYLON.Quaternion>mast.rotationQuaternion).y = gizmoResult.finalAngle
        break;
      case RotationType.EULER_ROT:
        mast.rotation.y = gizmoResult.finalAngle
        break;
    }
    //console.log(y)
  });

  gaffMovementGizmo = new BABYLON.AxisDragGizmo(new BABYLON.Vector3(0,1,0), BABYLON.Color3.Red(), utilLayer, undefined, 3, BABYLON.Color3.Teal())
  gaffMovementGizmo.updateGizmoRotationToMatchAttachedMesh = false;
  gaffMovementGizmo.updateGizmoPositionToMatchAttachedMesh = true;
  gaffMovementGizmo.attachedMesh = null
  gaffMovementGizmo.scaleRatio = .35
  gaffMovementGizmo.dragBehavior.onDragObservable.add((e) => {
    const y = gaff.position.y
    const minY = -3.7
    const maxY = 0.45
    let finalY = y
    if (y < minY){
      finalY = minY
    }
    else if (y > maxY){
      finalY = maxY
    }
    if (finalY != y){
      gaffMovementGizmo.dragBehavior.releaseDrag()
      gaff.position.y = finalY
    }
  });
  //TODO: rotating gizmos at while high speeds teleports them
  gaffRotationGizmo = new BABYLON.PlaneRotationGizmo(new BABYLON.Vector3(0,0,1), BABYLON.Color3.Green(), utilLayer, undefined, undefined, false, 3, BABYLON.Color3.Teal())
  gaffRotationGizmo.attachedMesh = null
  gaffRotationGizmo.updateGizmoRotationToMatchAttachedMesh = true;
  gaffRotationGizmo.updateGizmoPositionToMatchAttachedMesh = true;
  gaffRotationGizmo.sensitivity = .5
  gaffRotationGizmo.scaleRatio = .25
  gaffRotationGizmo.dragBehavior.onDragObservable.add((e) => {
    let z = (gaff.rotationQuaternion ? gaff.rotationQuaternion.z : gaff.rotation.z) * (180/Math.PI)
    //console.log((gaff.rotationQuaternion ? gaff.rotationQuaternion.z : 0)* (180/Math.PI), gaff.rotation.z)
    gaff.scaling = new BABYLON.Vector3(Math.round(gaff.scaling.x * 100)/100, Math.round(gaff.scaling.y * 100)/100, Math.round(gaff.scaling.z * 100)/100)
    const gizmoResult = rotateGizmo(z, 41.8, (gaff.rotationQuaternion ? gaff.rotationQuaternion : undefined), 15);
    if (gizmoResult.boundsHit){
      gaffRotationGizmo.dragBehavior.releaseDrag()
    }
    switch (gizmoResult.type){
      case RotationType.QUATERNION_ROT:
        (<BABYLON.Quaternion>gaff.rotationQuaternion).z = gizmoResult.finalAngle
        break;
      case RotationType.EULER_ROT:
        gaff.rotation.z = gizmoResult.finalAngle
        break;
    }
    //console.log(z)
  });
  // compassManager = new BABYLON.GizmoManager(scene)
  // compassManager.positionGizmoEnabled = true
  // compassManager.rotationGizmoEnabled = true
  // compassManager.usePointerToAttachGizmos = false
  // if (compassManager.gizmos.positionGizmo && compassManager.gizmos.rotationGizmo){
  //   compassManager.gizmos.positionGizmo.scaleRatio = .5
  //   compassManager.gizmos.positionGizmo.gizmoLayer = utilLayer
  //   compassManager.gizmos.positionGizmo.updateGizmoPositionToMatchAttachedMesh = true
  //   compassManager.gizmos.positionGizmo.updateGizmoRotationToMatchAttachedMesh = true
  //   compassManager.gizmos.positionGizmo.attachedMesh = testingMesh

  //   compassManager.gizmos.rotationGizmo.scaleRatio = .3
  //   compassManager.gizmos.rotationGizmo.gizmoLayer = utilLayer
  //   compassManager.gizmos.rotationGizmo.updateGizmoPositionToMatchAttachedMesh = true
  //   compassManager.gizmos.rotationGizmo.updateGizmoRotationToMatchAttachedMesh = true
  //   compassManager.gizmos.rotationGizmo.attachedMesh = testingMesh
  // }
  
}


const dirDisplays: Array<BABYLON.Mesh> = []
let defaultCompassDisplayColor: BABYLON.Color3
function setupCompassDisplay(){
  const numberDisplay = <BABYLON.Mesh> scene.getNodeById("NumberDisplay"); numberDisplay.isVisible = false
  const northDisplay = <BABYLON.Mesh> scene.getNodeById("NorthDisplay")
  const eastDisplay = <BABYLON.Mesh> scene.getNodeById("EastDisplay")
  const southDisplay = <BABYLON.Mesh> scene.getNodeById("SouthDisplay")
  const westDisplay = <BABYLON.Mesh> scene.getNodeById("WestDisplay")
  dirDisplays.splice(0)
  dirDisplays.push(northDisplay, eastDisplay, southDisplay, westDisplay)
  dirDisplays.forEach((i) => i.isVisible = false)
  dirDisplays.forEach((i) => i.rotationQuaternion = null)
  dirDisplays.forEach((i) => i.rotation = new BABYLON.Vector3(81.4 * (Math.PI/180), -83.7 * (Math.PI/180), -3.4 * (Math.PI/180)))
  dirDisplays[0].position = new BABYLON.Vector3(.69, -.555, -.10)
  dirDisplays[1].position = new BABYLON.Vector3(.69, -.56, -.12)
  dirDisplays[2].position = new BABYLON.Vector3(.7, -.54, -.10)
  dirDisplays[3].position = new BABYLON.Vector3(.69, -.56, -.15)
  defaultCompassDisplayColor = (<BABYLON.PBRMaterial>dirDisplays[0].material).albedoColor
}

function updateCompassDisplay(rotation: number) {
  let i = -1;
  dirDisplays.forEach((i) => i.isVisible = false)
  if (rotation >= -135 && rotation < -45){
    dirDisplays[0].isVisible = true//north
    i = 0
  }
  else if (rotation >= -45 && rotation < 45){
    dirDisplays[3].isVisible = true//west
    i = 3
  }
  else if (rotation >= 45 && rotation < 135){
    dirDisplays[2].isVisible = true//south
    i = 2
  }
  else{
    dirDisplays[1].isVisible = true//east
    i = 1
  }
  
  if (rotation % 90 == 0){
    (<BABYLON.PBRMaterial>dirDisplays[i].material).albedoColor = BABYLON.Color3.Lerp(BABYLON.Color3.Red(), BABYLON.Color3.Black(), .6)
  }
  else{
    (<BABYLON.PBRMaterial>dirDisplays[i].material).albedoColor = defaultCompassDisplayColor
  }
}


const enum RotationType{
  "QUATERNION_ROT",
  "EULER_ROT"
}
class RotationResult{
  type: RotationType = RotationType.QUATERNION_ROT
  boundsHit: boolean = false
  finalAngle: number = 0
  constructor(){
  }
}
function rotateGizmo(currentAngle: number, maxAngle: number, quaternionRot?: BABYLON.Quaternion, minAngle?: number): RotationResult{
  let res = new RotationResult()
  let finalRot = currentAngle;
  if (!minAngle){
    minAngle = maxAngle * -1
  }

  if (currentAngle < minAngle){
    finalRot = minAngle
  }
  else if (currentAngle > maxAngle){
    finalRot = maxAngle
  }

  if (finalRot != currentAngle){
    res.boundsHit = true
  }
  if (quaternionRot){
    res.finalAngle = finalRot * (Math.PI/180)
    res.type = RotationType.QUATERNION_ROT
  }
  else{
    res.finalAngle = finalRot * (Math.PI/180)
    res.type = RotationType.EULER_ROT
  }
  return res;
}


const acceleration = .02;
const MAX_VELOCITY = .2;
let velocity: number = 0;
const rotSpeed: number = 5 * (Math.PI/180); //5 deg
var newRotation: number = 0
function moveBoat(){
  if (!joinedWithName) { return; }

  if (actionParams.length == 0) { return; }
  //console.log("move boat")

  //moveNS = .5
  const inputWE = actionParams[0]
  const inputNS = actionParams[1]
  //console.log(actionParams)

  //TODO: acceleration / lerp with delta for smoother movement

  //if NS input, move boat forward/backward
  // "Every frame, you add your acceleration value (PLAYER_ACCELERATION) to the player's velocity until it reaches a maximum."
  if (inputNS == "N"){
    if (velocity < MAX_VELOCITY){
      velocity += acceleration
    }
    actionParams[1] = ""
  }
  else if (inputNS == "S"){
    if (velocity > 0){
      velocity -= acceleration
    }
    actionParams[1] = ""
  }

  //if WE input, turn on rudder
  if (inputWE == "W"){
    boatObj.addRotation(0, -1 * rotSpeed, 0)
    newRotation += rotSpeed
    actionParams[0] = ""
  }
  else if (inputWE == "E"){
    boatObj.addRotation(0, rotSpeed, 0)
    newRotation += (-1 * rotSpeed)
    actionParams[0] = ""
  }
  
  //console.log(newRotation)
}

const pressedMoveKeys: Array<string> = []
function addKeyListeners(){
  //console.log("added listeners")
  canvas.addEventListener("keydown", (event) => {
  //w/up = go forward, left/right = turn, down = slowly back up
  //change view = space, attack = shift, map = m
    const key = event.key
    //console.log(gameLoaded, joinedWithName)
    if (joinedWithName){
      if(key == "a" || key == "ArrowLeft"){
        actionParams[0] = "W";
      }
      else if(key == "d" || key == "ArrowRight"){
        actionParams[0] = "E";
      }
      else{
        actionParams[0] = "";
      }
      if(key === "w" || key == "ArrowUp"){
        actionParams[1] = "N";
      }
      else if(key == "s" || key == "ArrowDown"){
        actionParams[1] = "S";
      }
      else{
        actionParams[1] = "";
      }
      currentAction = moveBoat
      if (!pressedMoveKeys.includes(key)){
        pressedMoveKeys.push(key)
      }
      if (key == "p"){
        // if (compassManager.gizmos.rotationGizmo && compassManager.gizmos.positionGizmo){
        //   if (compassManager.gizmos.positionGizmo.attachedMesh == null){
        //     compassManager.gizmos.rotationGizmo.attachedMesh = testingMesh
        //     compassManager.gizmos.positionGizmo.attachedMesh = testingMesh
        //   }
        //   else{
        //     compassManager.gizmos.rotationGizmo.attachedMesh = null
        //     compassManager.gizmos.positionGizmo.attachedMesh = null
        //   }
        // }
      }
    }
  })

  canvas.addEventListener("keyup", (event) => {
    const key = event.key
    if (pressedMoveKeys.includes(key)){
      pressedMoveKeys.splice(pressedMoveKeys.indexOf(key), 1)
    }
    if (key == " "){
        changeShipView()
    }
  })
  scene.onPointerObservable.add((e) => {
    if (e.type == BABYLON.PointerEventTypes.POINTERDOWN && shipView){
      if (e.pickInfo?.pickedMesh == tiller){
        tillerRotationGizmo.attachedMesh = tiller
      }
      else if (e.pickInfo?.pickedMesh == mast){
        mastRotationGizmo.attachedMesh = mast
      }
    }
  })
}

var currentAction: CallableFunction = () => {};
var actionParams: Array<any> = [];
var delta;// = (engine).getDeltaTime()/1000 
async function queueClientAction(){
  if (gameLoaded){
    delta = (<BABYLON.Engine> engine).getDeltaTime()/1000
    //console.log("tick ", currentAction)
    let moveKeysPressed: boolean = false;
    velocity = Math.round(velocity*1000)/1000
    if (velocity != 0){
      if (pressedMoveKeys.includes("w") || pressedMoveKeys.includes("s") || pressedMoveKeys.includes("d") || pressedMoveKeys.includes("a") || 
        pressedMoveKeys.includes("ArrowUp") || pressedMoveKeys.includes("ArrowDown") || pressedMoveKeys.includes("ArrowRight") || pressedMoveKeys.includes("ArrowLeft")){//not moving, decelerate
        moveKeysPressed = true
        //console.log("move keys pressed " + pressedMoveKeys)
      }
    }
    //console.log(velocity)
    await currentAction()
    boatObj.locallyTranslate(new BABYLON.Vector3(velocity, 0, 0))

    ws.send(
      JSON.stringify(
        new ClientPacket(ClientPacketTypes.PLAYER_POSITION_UPDATE, 
        new PlayerLocation(
          [boatObj.absolutePosition.x, boatObj.absolutePosition.z],
          boatObj.rotation.y,
          velocity
    ))))

    //currentAction = () => {};
    //actionParams = [];

    if (shipView){
      shipCamera.parent = <BABYLON.TransformNode> scene.getNodeByName("camera-pivot")
      shipCamera.position = (<BABYLON.TransformNode>shipCamera.parent).position
      //shipCamera.position = ((<BABYLON.Mesh>shipCamera.parent) ? (<BABYLON.Mesh>shipCamera.parent).position : boatObj.position.add(new BABYLON.Vector3(-8, 25, -40)))
      //shipCamera.setTarget(new BABYLON.Vector3(boatObj.position.x, 3, boatObj.position.z))
      shipCamera.target = (<BABYLON.TransformNode> scene.getNodeByName("camera-target")).position
    }
    else{
      //oceanCamera.position = boatObj.position.add(new BABYLON.Vector3(0, 50, -3))
      oceanCamera.parent = <BABYLON.TransformNode> scene.getNodeByName("ocean-camera-pivot")
      //oceanCamera.position = (<BABYLON.TransformNode>oceanCamera.parent).position
      oceanCamera.target = (<BABYLON.TransformNode> scene.getNodeByName("camera-target")).position
    }
    // ground.position = new BABYLON.Vector3(boatObj.position.x, ground.position.y, boatObj.position.z)
    // waterMesh.position = new BABYLON.Vector3(boatObj.position.x, waterMesh.position.y, boatObj.position.z)
    //doesnt even look like u move
    dial.addRotation(0,newRotation,0)
    let rot = Math.round(BABYLON.Clamp(boatObj.rotation.y * (180/Math.PI), -180, 180))
    //console.log(rot)
    updateCompassDisplay(rot)
    tiller.rotationQuaternion = null
    tiller.rotation.y += newRotation
    if ((tiller.rotation.y * (180/Math.PI)) % 360 == 0){
      tiller.rotation.y = 0
    }
    if (tiller.rotation.y * (180/Math.PI) > TILLER_MAX_ROTATION){
      tiller.rotation.y = TILLER_MAX_ROTATION * (Math.PI/180)
    }
    else if (tiller.rotation.y * (180/Math.PI) < TILLER_MAX_ROTATION * -1){
      tiller.rotation.y = TILLER_MAX_ROTATION * -1 * (Math.PI/180)
    }
    //TODO: when tiller is rotated and moving, keep applying rotation
    newRotation = 0
  }
}