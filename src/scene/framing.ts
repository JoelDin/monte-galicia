import { type Box3, MathUtils, Vector3 } from 'three';

/** Classic oblique view: from the south, slightly turned to the east. */
const AZIMUTH = MathUtils.degToRad(24);
const ELEVATION = MathUtils.degToRad(46);
/** Share of the image (in its tightest direction) taken by the box. */
const FILL = 0.76;

/** Camera position and orbit centre that show the whole box centred in the image. */
export function frameBox(box: Box3, fov: number, aspect: number): { target: Vector3; position: Vector3 } {
  const target = box.getCenter(new Vector3());
  const back = new Vector3(
    Math.sin(AZIMUTH) * Math.cos(ELEVATION),
    Math.sin(ELEVATION),
    Math.cos(AZIMUTH) * Math.cos(ELEVATION),
  );
  const right = new Vector3(Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH));
  const up = new Vector3().crossVectors(back, right);
  const tanV = Math.tan(MathUtils.degToRad(fov / 2));
  const tanH = tanV * aspect;
  const corner = new Vector3();
  let distance = Math.max(40, box.min.distanceTo(box.max) * 2);
  // Perspective enlarges the near half, so centre and distance are refined with the real projection.
  for (let pass = 0; pass < 6; pass++) {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.sub(target);
      const depth = Math.max(1, distance - corner.dot(back));
      const px = corner.dot(right) / (depth * tanH);
      const py = corner.dot(up) / (depth * tanV);
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
    target.addScaledVector(right, ((x0 + x1) / 2) * tanH * distance);
    // The centre slides over the horizontal plane, seen foreshortened by the elevation angle.
    const slide = (((y0 + y1) / 2) * tanV * distance) / Math.sin(ELEVATION);
    target.x -= Math.sin(AZIMUTH) * slide;
    target.z -= Math.cos(AZIMUTH) * slide;
    distance = Math.max(40, (distance * Math.max(x1 - x0, y1 - y0)) / 2 / FILL);
  }
  return { position: target.clone().addScaledVector(back, distance), target };
}
