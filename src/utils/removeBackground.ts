// src/utils/removeBackground.ts

import '@tensorflow/tfjs-react-native';           // must come first
import * as tf from '@tensorflow/tfjs';
import { decodeJpeg, fetch } from '@tensorflow/tfjs-react-native';
import * as bodyPix from '@tensorflow-models/body-pix';
import * as ImageManipulator from 'expo-image-manipulator';

export async function removeBackground(uri: string): Promise<string> {
  // 1) Wait until TF is ready
  await tf.ready();

  // 2) Fetch the image binary
  const response = await fetch(uri, {}, { isBinary: true });
  const buffer = await response.arrayBuffer();
  const uint8 = new Uint8Array(buffer);

  // 3) Decode JPEG/PNG into a tensor
  const imageTensor = decodeJpeg(uint8);

  // 4) Load the Body-Pix model
  const net = await bodyPix.load();

  // 5) Run person segmentation
  const seg = await net.segmentPerson(imageTensor);

  console.log('Segmentation result:', seg);

  // 6) (Optional) build a mask you can composite later
  const mask = bodyPix.toMask(seg);

  // 7) For now just return the original uri.
  //    You can later use `ImageManipulator` to composite `mask` over `uri`.
  return uri;
}
