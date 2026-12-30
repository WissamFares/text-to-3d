import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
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

  const material = new THREE.MeshStandardMaterial({ color: piece.color })
  const mesh = new THREE.Mesh(geometry, material)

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

type Props = {
  pieces: Piece[]
}

export default function ModelViewer({ pieces }: Props) {
  // A reference to the <div> that will hold the 3D canvas.
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Scene: the 3D world.
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#dfe6ec')

    // Camera: where we look from. resize and fitCamera set the rest.
    const camera = new THREE.PerspectiveCamera(45)

    // Renderer: draws the scene into a <canvas>.
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    container.appendChild(renderer.domElement)

    // Lights: a soft light from everywhere, and a strong one like the sun.
    scene.add(new THREE.HemisphereLight('#ffffff', '#888888', 2))
    const sun = new THREE.DirectionalLight('#ffffff', 3)
    sun.position.set(5, 8, 6)
    scene.add(sun)

    // Ground: a plane is created standing up, so we lay it flat at y = 0.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshStandardMaterial({ color: '#9aa5a0' }),
    )
    ground.rotation.x = -Math.PI / 2
    scene.add(ground)

    // The model itself: a group, so that we can measure all pieces together.
    const model = new THREE.Group()
    for (const piece of pieces) {
      model.add(createMesh(piece))
    }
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
    window.addEventListener('resize', resize)
    fitCamera(camera, controls, model)

    // Draw again on every frame.
    renderer.setAnimationLoop(() => {
      controls.update()
      renderer.render(scene, camera)
    })

    // Cleanup: React runs this when the component is removed.
    return () => {
      renderer.setAnimationLoop(null)
      window.removeEventListener('resize', resize)
      controls.dispose()
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          object.material.dispose()
        }
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [pieces])

  return <div ref={containerRef} className="viewer" />
}
