package app.topend.api.nutrition.adapter.out.mongo;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PhotoReducerTest {

	static byte[] png(int width, int height) throws IOException {
		BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
		for (int x = 0; x < width; x += 7) {
			for (int y = 0; y < height; y += 5) {
				image.setRGB(x, y, 0xFF000000 | (x * 31 + y * 17));
			}
		}
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		ImageIO.write(image, "png", out);
		return out.toByteArray();
	}

	static String format(byte[] bytes) throws IOException {
		try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
			ImageReader reader = ImageIO.getImageReaders(in).next();
			return reader.getFormatName().toLowerCase();
		}
	}

	@Test
	void largePhotoBecomesJpegWithLongEdge1280() throws IOException {
		byte[] original = png(4000, 3000);

		byte[] reduced = PhotoReducer.reduce(original);

		BufferedImage read = ImageIO.read(new ByteArrayInputStream(reduced));
		assertThat(format(reduced)).isEqualTo("jpeg");
		assertThat(read.getWidth()).isEqualTo(1280);
		assertThat(read.getHeight()).isEqualTo(960);
		assertThat(reduced).isNotEqualTo(original);
	}

	@Test
	void portraitPhotoKeepsItsLongEdgeVertical() throws IOException {
		BufferedImage read = ImageIO.read(new ByteArrayInputStream(PhotoReducer.reduce(png(1500, 3000))));

		assertThat(read.getHeight()).isEqualTo(1280);
		assertThat(read.getWidth()).isEqualTo(640);
	}

	@Test
	void smallPhotoKeepsItsSizeButIsReEncodedAsJpeg() throws IOException {
		byte[] reduced = PhotoReducer.reduce(png(800, 600));

		BufferedImage read = ImageIO.read(new ByteArrayInputStream(reduced));
		assertThat(format(reduced)).isEqualTo("jpeg");
		assertThat(read.getWidth()).isEqualTo(800);
		assertThat(read.getHeight()).isEqualTo(600);
	}

	@Test
	void formatImageIoCannotReadIsKeptAsSent() {
		byte[] heicLike = { 0, 0, 0, 24, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c' };

		assertThat(PhotoReducer.reduce(heicLike)).isSameAs(heicLike);
	}

}
