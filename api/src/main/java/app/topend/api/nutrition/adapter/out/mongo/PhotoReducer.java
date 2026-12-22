package app.topend.api.nutrition.adapter.out.mongo;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;

/**
 * Reduces a meal photo to a JPEG with a long edge of at most 1,280 px (R86). A format ImageIO
 * cannot read is kept as sent: the web already reduces it to such a JPEG on the device.
 */
public final class PhotoReducer {

	public static final int LONG_EDGE = 1280;

	static final float QUALITY = 0.8f;

	private PhotoReducer() {
	}

	public static byte[] reduce(byte[] photo) {
		BufferedImage source;
		try {
			source = ImageIO.read(new ByteArrayInputStream(photo));
		}
		catch (IOException unreadable) {
			return photo;
		}
		if (source == null) {
			return photo;
		}
		double scale = Math.min(1.0, (double) LONG_EDGE / Math.max(source.getWidth(), source.getHeight()));
		int width = Math.max(1, (int) Math.round(source.getWidth() * scale));
		int height = Math.max(1, (int) Math.round(source.getHeight() * scale));
		BufferedImage reduced = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
		Graphics2D graphics = reduced.createGraphics();
		try {
			graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
			graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
			graphics.setColor(Color.WHITE);
			graphics.fillRect(0, 0, width, height);
			graphics.drawImage(source, 0, 0, width, height, null);
		}
		finally {
			graphics.dispose();
		}
		return jpeg(reduced);
	}

	private static byte[] jpeg(BufferedImage image) {
		ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		try (ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
			writer.setOutput(stream);
			ImageWriteParam params = writer.getDefaultWriteParam();
			params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
			params.setCompressionQuality(QUALITY);
			writer.write(null, new IIOImage(image, null, null), params);
		}
		catch (IOException failed) {
			throw new UncheckedIOException(failed);
		}
		finally {
			writer.dispose();
		}
		return out.toByteArray();
	}

}
