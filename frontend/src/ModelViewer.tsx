import { useEffect, useRef } from 'react'
import type { PointerEvent } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { createMat } from './mat'
import type { Piece } from './types'

// Turns one piece from the list into a Three.js object.
function createMesh(piece: Piece) {
  let geometry: THREE.BufferGeometry

  if (piece.shape === 'box') {
    const [length, height, width] = piece.size
    geometry = new THREE.BoxGeometry(length, height, width)
  } else {
    const [radius, height] = piece.size
    // Three.js asks for a top and a bottom radius. 48 sides look round.
    geometry = new THREE.CylinderGeometry(radius, radius, height, 48)
  }

  const material = new THREE.MeshStandardMaterial({
    color: piece.color,
    // Push the sides back a tiny bit, so the edge lines don't flicker.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  const mesh = new THREE.Mesh(geometry, material)

  // Thin gray lines on the edges. Light alone can't separate the sides of a
  // black piece, and half-transparent gray is visible on black and on white.
  mesh.add(
    new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 30),
      new THREE.LineBasicMaterial({ color: '#808080', transparent: true, opacity: 0.6 }),
    ),
  )

  const [x, y, z] = piece.position
  mesh.position.set(x, y, z)

  // The JSON uses degrees, but Three.js uses radians.
  const [rx, ry, rz] = piece.rotation
  mesh.rotation.set(
    THREE.MathUtils.degToRad(rx),
    THREE.MathUtils.degToRad(ry),
    THREE.MathUtils.degToRad(rz),
  )

  return mesh
}

// Moves the camera so that the whole model fills most of the view.
function fitCamera(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  model: THREE.Object3D,
) {
  // The smallest box around the whole model ("true" = measure exactly).
  const box = new THREE.Box3().setFromObject(model, true)
  const center = box.getCenter(new THREE.Vector3())

  // Look at the center from the front, the side and a bit above.
  const direction = new THREE.Vector3(5, 2.5, 6).normalize()
  camera.position.copy(center).add(direction)
  camera.lookAt(center)

  // How much we can see up and sideways at a distance of 1 meter.
  const viewUp = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const viewSide = viewUp * camera.aspect

  // Every corner of the box must fit. The corner that needs the most room wins.
  const toCameraView = camera.quaternion.clone().invert()
  let distance = 0
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        // Now x = right, y = up and z = toward the camera.
        const corner = new THREE.Vector3(x, y, z).sub(center).applyQuaternion(toCameraView)
        distance = Math.max(
          distance,
          corner.z + Math.abs(corner.x) / viewSide,
          corner.z + Math.abs(corner.y) / viewUp,
        )
      }
    }
  }
  distance *= 1.1 // a small margin

  camera.position.copy(center).addScaledVector(direction, distance)
  // The camera only draws things between "near" and "far".
  camera.near = distance / 100
  camera.far = distance * 10 + 100
  camera.updateProjectionMatrix()
  controls.target.copy(center)
}

// The orange lines around the selected piece.
function createOutline(mesh: THREE.Mesh) {
  // Normal lines are always 1 pixel thin, so we use the thick lines of Three.js.
  const outline = new LineSegments2(
    new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(mesh.geometry, 30)),
    // Without depthTest, we also see the lines behind other pieces.
    new LineMaterial({ color: '#ff6b1a', linewidth: 3, depthTest: false, transparent: true }),
  )
  outline.renderOrder = 1 // draw it last, on top of everything
  return outline
}

// Frees the memory of everything inside an object.
function disposeAll(parent: THREE.Object3D) {
  parent.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
      object.geometry.dispose()
      object.material.map?.dispose() // the picture of a number on the mat
      object.material.dispose()
    }
  })
}

// The things we create once and need again later.
type View = {
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  model: THREE.Group
}

type Props = {
  pieces: Piece[]
  modelNumber: number // goes up when a new model is generated
  selected: number | null // the place of the selected piece in the list
  onSelect: (index: number | null) => void
}

export default function ModelViewer({ pieces, modelNumber, selected, onSelect }: Props) {
  // A reference to the <div> that will hold the 3D canvas.
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<View | null>(null)
  // Where the mouse went down. It is null when no click is going on.
  const mouseDownRef = useRef<{ x: number; y: number } | null>(null)

  // 1. Once, at the start: create the scene, the camera and the lights.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Scene: the 3D world.
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#cbbfa8')

    // Camera: where we look from. resize and fitCamera set the rest.
    const camera = new THREE.PerspectiveCamera(45)

    // Renderer: draws the scene into a <canvas>.
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    container.appendChild(renderer.domElement)

    // Lights: a soft one from everywhere, a strong "sun" and a weak one from
    // behind. Every side of a box gets a different amount of light, and together
    // they are just enough to make the top of a white box really white.
    scene.add(new THREE.HemisphereLight('#ffffff', '#dadada', 1.77))
    const sun = new THREE.DirectionalLight('#ffffff', 1.73)
    sun.position.set(3, 8, 6)
    scene.add(sun)
    const backLight = new THREE.DirectionalLight('#ffffff', 0.65)
    backLight.position.set(-8, 2, -3)
    scene.add(backLight)

    // Ground: a cutting mat with a line every meter.
    scene.add(createMat())

    // The model: an empty group for now. Part 2 puts the pieces in it.
    const model = new THREE.Group()
    scene.add(model)

    // Mouse controls: drag to rotate, scroll to zoom.
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.maxPolarAngle = Math.PI / 2 - 0.02 // stay above the ground

    // Keep the drawing the same size as the <div>.
    function resize() {
      const { clientWidth, clientHeight } = container!
      if (clientWidth === 0 || clientHeight === 0) return
      camera.aspect = clientWidth / clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(clientWidth, clientHeight)
    }
    resize()
    const sizeWatcher = new ResizeObserver(resize) // runs when the <div> changes size
    sizeWatcher.observe(container)

    // Draw again on every frame.
    renderer.setAnimationLoop(() => {
      controls.update()
      renderer.render(scene, camera)
    })

    viewRef.current = { camera, controls, model }

    // Cleanup: React runs this when the component is removed.
    return () => {
      viewRef.current = null
      renderer.setAnimationLoop(null)
      sizeWatcher.disconnect()
      controls.dispose()
      disposeAll(scene)
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  // 2. When the pieces change: replace the old pieces. The camera stays.
  useEffect(() => {
    const model = viewRef.current?.model
    if (!model) return
    for (const piece of pieces) {
      model.add(createMesh(piece))
    }
    return () => {
      disposeAll(model)
      model.clear()
    }
  }, [pieces])

  // 3. When the selection changes: draw lines around the selected piece.
  useEffect(() => {
    if (selected === null) return
    const mesh = viewRef.current?.model.children[selected]
    if (!(mesh instanceof THREE.Mesh)) return
    const outline = createOutline(mesh)
    mesh.add(outline)
    return () => {
      disposeAll(outline)
      outline.removeFromParent()
    }
  }, [pieces, selected])

  // 4. Only when a new model is generated: move the camera.
  useEffect(() => {
    const view = viewRef.current
    if (view) fitCamera(view.camera, view.controls, view.model)
  }, [modelNumber])

  function handleMouseDown(event: PointerEvent) {
    if (event.button === 0) mouseDownRef.current = { x: event.clientX, y: event.clientY }
  }

  function handleMouseMove(event: PointerEvent) {
    const down = mouseDownRef.current
    if (!down) return
    // More than 5 pixels away: this is a drag that rotates the view, not a click.
    const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y)
    if (distance > 5) mouseDownRef.current = null
  }

  function handleMouseUp(event: PointerEvent) {
    const view = viewRef.current
    if (!mouseDownRef.current || !view) return
    mouseDownRef.current = null

    // Three.js wants the mouse position from -1 to 1, with y going up.
    const area = event.currentTarget.getBoundingClientRect()
    const mouse = new THREE.Vector2(
      ((event.clientX - area.left) / area.width) * 2 - 1,
      -((event.clientY - area.top) / area.height) * 2 + 1,
    )

    // Shoot a line from the camera through the mouse. The first piece it hits
    // is the one we clicked. "false" = ignore the lines inside a piece.
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(mouse, view.camera)
    const hits = raycaster.intersectObjects(view.model.children, false)
    onSelect(hits.length > 0 ? view.model.children.indexOf(hits[0].object) : null)
  }

  return (
    <div
      ref={containerRef}
      className="viewer"
      onPointerDown={handleMouseDown}
      onPointerMove={handleMouseMove}
      onPointerUp={handleMouseUp}
    />
  )
}
