/**
 * Scene photos by DescribeStep id. The file name is the scene id, so the photo on screen
 * is the one the sample answer describes. Sources and licences (Wikimedia Commons):
 *   shuk.jpg            Shlomo Roded, CC BY 2.5
 *   cafe.jpg            Spielvogel, CC0
 *   beach.jpg           Kajaanifoto, CC BY-SA 4.0
 *   bus.jpg             John Robert McPherson, CC BY-SA 4.0
 *   train.jpg           Jean-Louis Zimmermann, CC BY 2.0
 *   supermarket.jpg     Simmremmai, CC BY-SA 3.0
 *   park.jpg            Shixart1985, CC BY 2.0
 *   telaviv-street.jpg  Leon Yaakov, CC BY 2.0
 *   family-dinner.jpg   unknown, public domain
 */
export const SCENE_IMAGES: Record<string, number> = {
  shuk: require("../assets/scenes/shuk.jpg"),
  cafe: require("../assets/scenes/cafe.jpg"),
  beach: require("../assets/scenes/beach.jpg"),
  bus: require("../assets/scenes/bus.jpg"),
  train: require("../assets/scenes/train.jpg"),
  supermarket: require("../assets/scenes/supermarket.jpg"),
  park: require("../assets/scenes/park.jpg"),
  "telaviv-street": require("../assets/scenes/telaviv-street.jpg"),
  "family-dinner": require("../assets/scenes/family-dinner.jpg"),
};
