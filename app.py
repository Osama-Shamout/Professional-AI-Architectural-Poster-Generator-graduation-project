import streamlit as st
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import io
from datetime import datetime
import os
import xml.etree.ElementTree as ET
from sklearn.cluster import KMeans
import google.generativeai as genai
from pathlib import Path
import matplotlib.font_manager as fm

# Configure streamlit page
st.set_page_config(
    page_title="Professional AI Architectural Poster Generator",
    page_icon="🎨",
    layout="wide"
)

GEMINI_API_KEY = "AIzaSyDfMgovyOJKpaa4lhdrs6WLCO4IplCvqlI"

genai.configure(api_key=GEMINI_API_KEY)

class ProfessionalPosterGenerator:
    """Professional architectural poster generator that creates layouts based on training samples."""

    def __init__(self):
        self.class_mapping = None
        self.annotation_samples = []

        # Load system and custom fonts
        self.load_fonts()

    def load_fonts(self):
        """Load available system and custom fonts"""
        # Get all available system fonts
        system_fonts = fm.findSystemFonts(fontpaths=None, fontext='ttf')
        
        # Map of font family names to paths
        self.font_paths = {}
        self.font_styles = {}
        
        # Standard font options with styles
        self.font_options = {
            'Arial': {'Regular': None, 'Bold': None, 'Italic': None},
            'Times New Roman': {'Regular': None, 'Bold': None, 'Italic': None},
            'Helvetica': {'Regular': None, 'Bold': None, 'Italic': None},
            'Calibri': {'Regular': None, 'Bold': None, 'Italic': None},
            'Roboto': {'Regular': None, 'Bold': None, 'Italic': None},
            'System Default': {'Regular': None, 'Bold': None, 'Italic': None}
        }
        
        # Populate font paths
        for font_path in system_fonts:
            try:
                font = fm.FontProperties(fname=font_path)
                family_name = font.get_name()
                
                # Check if this is a font family we're interested in
                for font_family in self.font_options.keys():
                    if font_family.lower() in family_name.lower():
                        # Determine style
                        style = 'Regular'
                        if 'bold' in font_path.lower():
                            style = 'Bold'
                        elif 'italic' in font_path.lower() or 'oblique' in font_path.lower():
                            style = 'Italic'
                        
                        # Save path
                        if style in self.font_options[font_family]:
                            self.font_options[font_family][style] = font_path
                            self.font_paths[f"{font_family}-{style}"] = font_path
            except:
                continue
        
        # Ensure we have at least System Default font
        self.font_options['System Default']['Regular'] = None
        
        # Initialize session state
        self._initialize_session_state()

    def _initialize_session_state(self):
        """Initialize all session state variables."""
        session_vars = {
            'uploaded_files': [],
            'generated_content': {},
            'color_palette': [],
            'mode': 'enhance',
            'annotation_samples': [],
            'edited_content': {},
            'selected_font': 'Arial',
            'selected_font_style': 'Regular',
            'font_size_multiplier': 1.0,
            'text_shadow': False,
            'text_outline': False,
            'text_bold': False,
            'color_usage': {},
            'logo_element': None,
            'title_size_factor': 3.0,
            'concept_size_factor': 2.0,
            'desc_size_factor': 1.5,
            'content_placement': {},
            'processed_poster': None,
            'current_layout': None,
            'status_log': [],
            'manual_crops': {},
            'section_background_colors': [],
            'elevation_background_colors': [],
            'image_positions': {},
            'preview_needs_update': False,
            'current_preview': None,
            'last_edited_element_id': None,
        }

        # Initialize any missing state variables
        for var, default in session_vars.items():
            if var not in st.session_state:
                st.session_state[var] = default

        # Restore annotation samples from session state
        if st.session_state.annotation_samples:
            self.annotation_samples = st.session_state.annotation_samples

    def log_status(self, message):
        """Add a timestamped status message to the log"""
        timestamp = datetime.now().strftime('%H:%M:%S')
        st.session_state.status_log.append(f"{timestamp}: {message}")
        # Keep only the last 20 messages to avoid clutter
        if len(st.session_state.status_log) > 20:
            st.session_state.status_log = st.session_state.status_log[-20:]

    def parse_annotation_samples(self, annotation_dir):
        """Parse annotation files to learn from training samples."""
        try:
            self.annotation_samples = []

            if not os.path.exists(annotation_dir):
                self.log_status(f"Annotation directory not found: {annotation_dir}")
                return False

            # Parse all XML annotations
            for xml_file in os.listdir(annotation_dir):
                if not xml_file.endswith('.xml'):
                    continue

                xml_path = os.path.join(annotation_dir, xml_file)
                try:
                    tree = ET.parse(xml_path)
                    root = tree.getroot()

                    # Extract image dimensions
                    size = root.find('size')
                    width = int(size.find('width').text)
                    height = int(size.find('height').text)

                    # Extract all bounding boxes
                    objects = []
                    for obj in root.findall('object'):
                        name = obj.find('name').text
                        bndbox = obj.find('bndbox')
                        x1 = int(bndbox.find('xmin').text)
                        y1 = int(bndbox.find('ymin').text)
                        x2 = int(bndbox.find('xmax').text)
                        y2 = int(bndbox.find('ymax').text)

                        objects.append({
                            'type': name,
                            'x': x1,
                            'y': y1,
                            'width': x2 - x1,
                            'height': y2 - y1,
                            'x1': x1,
                            'y1': y1,
                            'x2': x2,
                            'y2': y2
                        })

                    self.annotation_samples.append({
                        'filename': root.find('filename').text,
                        'width': width,
                        'height': height,
                        'objects': objects
                    })

                except Exception as e:
                    self.log_status(f"Error parsing {xml_file}: {str(e)}")
                    continue

            # Save to session state
            st.session_state.annotation_samples = self.annotation_samples

            self.log_status(f"Loaded {len(self.annotation_samples)} annotation samples")
            return True

        except Exception as e:
            self.log_status(f"Error loading annotations: {str(e)}")
            return False

    def update_preview(self, image_id):
        """Trigger preview update when image parameters change."""
        st.session_state.preview_needs_update = True
        st.session_state.last_edited_element_id = image_id

    def create_position_preview(self, image, crop_params, position_data, preview_size):
        """Creates a preview canvas showing image position"""
        # Create a small preview canvas with default white background
        preview_canvas = Image.new('RGB', preview_size, color='#FFFFFF')
        
        if 'right' in crop_params and 'bottom' in crop_params:
            # Get the cropped image dimensions
            crop_width = crop_params['right'] - crop_params['left']
            crop_height = crop_params['bottom'] - crop_params['top']

            # Scale the image proportionally for preview
            preview_img_width = int(80 * position_data['resize_factor'])
            preview_img_height = int(crop_height * (preview_img_width / crop_width))

            # Create a small version of the cropped image
            if preview_img_height > 0:
                # Calculate position in preview, centered with offsets applied
                center_x = preview_size[0] // 2
                center_y = preview_size[1] // 2
                paste_x = center_x - preview_img_width // 2 + int(position_data['offset_x'] * 0.5)
                paste_y = center_y - preview_img_height // 2 + int(position_data['offset_y'] * 0.5)

                # Draw a rectangle representing the image
                draw = ImageDraw.Draw(preview_canvas)
                draw.rectangle(
                    [(paste_x, paste_y),
                    (paste_x + preview_img_width, paste_y + preview_img_height)],
                    fill="#BBBBBB",
                    outline="#555555"
                )

                # Add crosshairs to mark center
                draw.line([(center_x, 0), (center_x, preview_size[1])], fill='#AAAAAA', width=1)
                draw.line([(0, center_y), (preview_size[0], center_y)], fill='#AAAAAA', width=1)

                # Add text label
                font = ImageFont.load_default()
                draw.text((paste_x + 5, paste_y + 5), "Image", fill="#000000", font=font)
                
        return preview_canvas

    def create_crop_overlay(self, image, crop_params):
        """Creates an image with crop overlay and grid lines"""
        # Draw crop overlay on image
        img_array = np.array(image)
        overlay_img = Image.fromarray(img_array).copy()
        draw = ImageDraw.Draw(overlay_img)

        # Get dimensions
        crop_width = crop_params['right'] - crop_params['left']
        crop_height = crop_params['bottom'] - crop_params['top']

        # Draw crop rectangle
        draw.rectangle([
            crop_params['left'], crop_params['top'],
            crop_params['right'], crop_params['bottom']
        ], outline=(255, 0, 0), width=2)

        # Add grid lines for rule of thirds
        third_h1 = crop_params['left'] + (crop_width // 3)
        third_h2 = crop_params['left'] + (crop_width * 2 // 3)
        third_v1 = crop_params['top'] + (crop_height // 3)
        third_v2 = crop_params['top'] + (crop_height * 2 // 3)

        # Draw grid lines
        draw.line([(third_h1, crop_params['top']), (third_h1, crop_params['bottom'])], fill=(255, 255, 0), width=1)
        draw.line([(third_h2, crop_params['top']), (third_h2, crop_params['bottom'])], fill=(255, 255, 0), width=1)
        draw.line([(crop_params['left'], third_v1), (crop_params['right'], third_v1)], fill=(255, 255, 0), width=1)
        draw.line([(crop_params['left'], third_v2), (crop_params['right'], third_v2)], fill=(255, 255, 0), width=1)

        # Show dimension text
        text_pos_y = crop_params['bottom'] + 5
        if text_pos_y >= image.height:
            text_pos_y = crop_params['bottom'] - 20
        draw.text((crop_params['left'], text_pos_y), f"{crop_width} x {crop_height}", fill=(255, 255, 255))
        
        return overlay_img

    def resize_for_display(self, overlay_img, max_display_width, max_display_height):
        """Resizes image for display if needed"""
        # Check if we need to resize for display
        if overlay_img.height > max_display_height or overlay_img.width > max_display_width:
            width_scale = max_display_width / overlay_img.width if overlay_img.width > max_display_width else 1
            height_scale = max_display_height / overlay_img.height if overlay_img.height > max_display_height else 1
            scale = min(width_scale, height_scale)

            display_width = int(overlay_img.width * scale)
            display_height = int(overlay_img.height * scale)
            display_img = overlay_img.resize((display_width, display_height), Image.LANCZOS)
            return display_img
        else:
            return overlay_img

    def apply_image_edits(self, image, crop_params):
        """Applies all edits (crop, scale, rotate, flip) to image"""
        # Apply cropping
        result = image.crop((
            crop_params['left'],
            crop_params['top'],
            crop_params['right'],
            crop_params['bottom']
        ))

        # Apply flips
        if crop_params.get('flip_h', False):
            result = result.transpose(Image.FLIP_LEFT_RIGHT)
        if crop_params.get('flip_v', False):
            result = result.transpose(Image.FLIP_TOP_BOTTOM)

        # Apply rotation if needed
        if crop_params.get('rotation', 0) != 0:
            # Use expand=True to prevent cropping the rotated image
            result = result.rotate(
                crop_params['rotation'],
                resample=Image.BICUBIC,
                expand=True
            )

        # Apply scaling
        if crop_params['scale'] != 100:
            new_width = int(result.width * crop_params['scale'] / 100)
            new_height = int(result.height * crop_params['scale'] / 100)
            result = result.resize((new_width, new_height), Image.LANCZOS)
            
        return result

    # ADD THE MISSING FONT LOADING METHOD
    def load_font(self, size, font_family, style, use_bold=False):
        """Load font with the specified size and style"""
        try:
            # Use the selected font if available
            font_key = f"{font_family}-{style}"
            if font_key in self.font_paths and self.font_paths[font_key]:
                return ImageFont.truetype(self.font_paths[font_key], size)
            
            # If bold is requested and we're not already using Bold style, try to find a bold font
            if use_bold and style != 'Bold':
                bold_key = f"{font_family}-Bold"
                if bold_key in self.font_paths and self.font_paths[bold_key]:
                    return ImageFont.truetype(self.font_paths[bold_key], size)
            
            # Fallback to system font
            if font_family in self.font_options:
                for style_key in ['Regular', 'Bold', 'Italic']:
                    if self.font_options[font_family][style_key]:
                        return ImageFont.truetype(self.font_options[font_family][style_key], size)
            
            # Last resort fallback - try to load a common system font
            common_fonts = [
                'Arial.ttf', 'arial.ttf',
                'Verdana.ttf', 'verdana.ttf',
                'Tahoma.ttf', 'tahoma.ttf',
                'Times.ttf', 'times.ttf',
                'TimesNewRoman.ttf', 'times new roman.ttf'
            ]
            
            for font_name in common_fonts:
                try:
                    return ImageFont.truetype(font_name, size)
                except:
                    pass
            
            # Final fallback to default font
            return ImageFont.load_default()
        except Exception as e:
            self.log_status(f"Error loading font: {str(e)}")
            return ImageFont.load_default()

    def advanced_image_editor(self, image, image_id):
        """Enhanced image cropping and positioning interface with visual feedback and real-time preview"""
        if image is None:
            return None

        # Create a two-column layout: controls on left, previews on right
        main_left, main_right = st.columns([1, 1])

        with main_left:
            # Display image with dimensions
            width, height = image.size
            st.markdown(f"**Image Size:** {width} x {height}")

            # Get current cropping parameters from session state or use defaults
            if image_id in st.session_state.manual_crops:
                crop_params = st.session_state.manual_crops[image_id]
            else:
                # Initial default crop is the full image
                crop_params = {
                    'left': 0,
                    'top': 0,
                    'right': width,
                    'bottom': height,
                    'scale': 100,
                    'rotation': 0,
                    'flip_h': False,
                    'flip_v': False
                }
                st.session_state.manual_crops[image_id] = crop_params

            # Create tabs for different adjustment types
            edit_tabs = st.tabs(["Crop", "Position", "Scale & Rotate"])

            with edit_tabs[0]:
                # Create crop boundary controls with finer adjustments and editable number inputs
                st.markdown("### Crop Boundaries")
                crop_params['left'] = st.slider(f"Left", 0, width-10, crop_params['left'], step=1, 
                                              key=f"left_slider_{image_id}", 
                                              on_change=lambda: self.update_preview(image_id))
                
                crop_params['left'] = st.number_input(f"Left (Exact)", min_value=0, max_value=width-10, 
                                                    value=crop_params['left'], key=f"left_input_{image_id}", 
                                                    on_change=lambda: self.update_preview(image_id))

                crop_params['top'] = st.slider(f"Top", 0, height-10, crop_params['top'], step=1, 
                                            key=f"top_slider_{image_id}", 
                                            on_change=lambda: self.update_preview(image_id))
                
                crop_params['top'] = st.number_input(f"Top (Exact)", min_value=0, max_value=height-10, 
                                                   value=crop_params['top'], key=f"top_input_{image_id}", 
                                                   on_change=lambda: self.update_preview(image_id))

                crop_params['right'] = st.slider(f"Right", crop_params['left']+10, width, crop_params['right'], step=1, 
                                              key=f"right_slider_{image_id}", 
                                              on_change=lambda: self.update_preview(image_id))
                
                crop_params['right'] = st.number_input(f"Right (Exact)", min_value=crop_params['left']+10, max_value=width, 
                                                     value=crop_params['right'], key=f"right_input_{image_id}", 
                                                     on_change=lambda: self.update_preview(image_id))

                crop_params['bottom'] = st.slider(f"Bottom", crop_params['top']+10, height, crop_params['bottom'], step=1, 
                                                key=f"bottom_slider_{image_id}", 
                                                on_change=lambda: self.update_preview(image_id))
                
                crop_params['bottom'] = st.number_input(f"Bottom (Exact)", min_value=crop_params['top']+10, max_value=height, 
                                                      value=crop_params['bottom'], key=f"bottom_input_{image_id}", 
                                                      on_change=lambda: self.update_preview(image_id))

                # Quick crop presets using separate buttons without nesting columns
                st.markdown("### Quick Presets")
                
                # Create buttons side by side without columns, in a single row
                col1 = st.container()
                
                # Full Image button
                if st.button("Full Image", key=f"full_{image_id}", 
                           on_click=lambda: self.update_preview(image_id)):
                    crop_params['left'] = 0
                    crop_params['top'] = 0
                    crop_params['right'] = width
                    crop_params['bottom'] = height
                
                # Center button (on the same line)
                if st.button("Center", key=f"center_{image_id}", 
                          on_click=lambda: self.update_preview(image_id)):
                    # Crop 80% of the center
                    margin_x = int(width * 0.1)
                    margin_y = int(height * 0.1)
                    crop_params['left'] = margin_x
                    crop_params['top'] = margin_y
                    crop_params['right'] = width - margin_x
                    crop_params['bottom'] = height - margin_y
                
                # Create a new row for the next set of buttons
                col2 = st.container()
                
                # Rule of Thirds button
                if st.button("Rule of Thirds", key=f"thirds_{image_id}", 
                          on_click=lambda: self.update_preview(image_id)):
                    # Crop to emphasize rule of thirds points
                    crop_params['left'] = int(width * 0.2)
                    crop_params['top'] = int(height * 0.2)
                    crop_params['right'] = int(width * 0.8)
                    crop_params['bottom'] = int(height * 0.8)
                
                # Golden Ratio button
                if st.button("Golden Ratio", key=f"golden_{image_id}", 
                          on_click=lambda: self.update_preview(image_id)):
                    # Use golden ratio for cropping (approximately 1.618:1)
                    if width > height:
                        new_width = int(height * 1.618)
                        if new_width <= width:
                            offset = (width - new_width) // 2
                            crop_params['left'] = offset
                            crop_params['right'] = width - offset
                            crop_params['top'] = 0
                            crop_params['bottom'] = height
                        else:
                            new_height = int(width / 1.618)
                            offset = (height - new_height) // 2
                            crop_params['left'] = 0
                            crop_params['right'] = width
                            crop_params['top'] = offset
                            crop_params['bottom'] = height - offset
                    else:
                        new_height = int(width * 1.618)
                        if new_height <= height:
                            offset = (height - new_height) // 2
                            crop_params['left'] = 0
                            crop_params['right'] = width
                            crop_params['top'] = offset
                            crop_params['bottom'] = height - offset
                        else:
                            new_width = int(height / 1.618)
                            offset = (width - new_width) // 2
                            crop_params['left'] = offset
                            crop_params['right'] = width - offset
                            crop_params['top'] = 0
                            crop_params['bottom'] = height

            with edit_tabs[1]:
                # Position adjustments for the poster - to be applied later in placement
                st.markdown("### Position in Poster")

                # Get or initialize position data
                if image_id not in st.session_state.image_positions:
                    st.session_state.image_positions[image_id] = {
                        'offset_x': 0,
                        'offset_y': 0,
                        'resize_factor': 1.0  # Initialize resize factor
                    }

                position_data = st.session_state.image_positions[image_id]

                # Position controls
                st.markdown("#### Position Controls")
                # Position offset controls with editable number inputs
                position_data['offset_x'] = st.slider("Horizontal Offset", -width, width, position_data['offset_x'],
                                                    key=f"pos_x_slider_{image_id}",
                                                    on_change=lambda: self.update_preview(image_id))

                position_data['offset_x'] = st.number_input("Horizontal Offset (Exact)", min_value=-width, max_value=width,
                                                            value=position_data['offset_x'], key=f"pos_x_input_{image_id}",
                                                            on_change=lambda: self.update_preview(image_id))

                position_data['offset_y'] = st.slider("Vertical Offset", -height, height, position_data['offset_y'],
                                                    key=f"pos_y_slider_{image_id}",
                                                    on_change=lambda: self.update_preview(image_id))

                position_data['offset_y'] = st.number_input("Vertical Offset (Exact)", min_value=-height, max_value=height,
                                                            value=position_data['offset_y'], key=f"pos_y_input_{image_id}",
                                                            on_change=lambda: self.update_preview(image_id))

                # Resize factor for the image with editable number input
                position_data['resize_factor'] = st.slider("Resize Factor", 0.1, 2.0, position_data['resize_factor'],
                                                        step=0.1, key=f"resize_slider_{image_id}",
                                                        on_change=lambda: self.update_preview(image_id))

                position_data['resize_factor'] = st.number_input("Resize Factor (Exact)", min_value=0.1, max_value=2.0,
                                                                value=position_data['resize_factor'], step=0.1,
                                                                key=f"resize_input_{image_id}",
                                                                on_change=lambda: self.update_preview(image_id))

                # Update position data in session state
                st.session_state.image_positions[image_id] = position_data

            with edit_tabs[2]:
                # Advanced transformation controls with editable number inputs
                st.markdown("### Scale & Rotate")

                # Scale slider with finer control and editable number input
                crop_params['scale'] = st.slider(f"Scale %", 50, 200, crop_params['scale'], step=1, 
                                              key=f"scale_slider_{image_id}", 
                                              on_change=lambda: self.update_preview(image_id))
                
                crop_params['scale'] = st.number_input(f"Scale % (Exact)", min_value=50, max_value=200, 
                                                     value=crop_params['scale'], key=f"scale_input_{image_id}", 
                                                     on_change=lambda: self.update_preview(image_id))

                # Add rotation control with editable number input
                if 'rotation' not in crop_params:
                    crop_params['rotation'] = 0
                    
                crop_params['rotation'] = st.slider(f"Rotation (degrees)", -180, 180, crop_params['rotation'], step=1, 
                                                  key=f"rotation_slider_{image_id}", 
                                                  on_change=lambda: self.update_preview(image_id))
                
                crop_params['rotation'] = st.number_input(f"Rotation (degrees) (Exact)", min_value=-180, max_value=180, 
                                                        value=crop_params['rotation'], key=f"rotation_input_{image_id}", 
                                                        on_change=lambda: self.update_preview(image_id))

                # Flip controls
                with st.container():
                    if 'flip_h' not in crop_params:
                        crop_params['flip_h'] = False
                    if 'flip_v' not in crop_params:
                        crop_params['flip_v'] = False

                    crop_params['flip_h'] = st.checkbox("Flip Horizontal", crop_params['flip_h'],
                                                    key=f"flip_h_{image_id}",
                                                    on_change=lambda: self.update_preview(image_id))

                    crop_params['flip_v'] = st.checkbox("Flip Vertical", crop_params['flip_v'],
                                                    key=f"flip_v_{image_id}",
                                                    on_change=lambda: self.update_preview(image_id))

                # Reset button
                if st.button("Reset All Adjustments", key=f"reset_{image_id}", 
                           on_click=lambda: self.update_preview(image_id)):
                    crop_params = {
                        'left': 0,
                        'top': 0,
                        'right': width,
                        'bottom': height,
                        'scale': 100,
                        'rotation': 0,
                        'flip_h': False,
                        'flip_v': False
                    }
                    st.session_state.manual_crops[image_id] = crop_params
                    st.session_state.image_positions[image_id] = {
                        'offset_x': 0,
                        'offset_y': 0,
                        'resize_factor': 1.0
                    }
                    st.rerun()

        with main_right:
            # Display current crop dimensions
            crop_width = crop_params['right'] - crop_params['left']
            crop_height = crop_params['bottom'] - crop_params['top']
            st.markdown(f"**Crop Size:** {crop_width} x {crop_height}")

            # Calculate final size after scaling
            final_width = int(crop_width * crop_params['scale'] / 100)
            final_height = int(crop_height * crop_params['scale'] / 100)
            st.markdown(f"**Final Size:** {final_width} x {final_height}")

            # Create crop overlay visual
            overlay_img = self.create_crop_overlay(image, crop_params)

            # Resize for display
            max_display_height = 400
            max_display_width = 500
            display_img = self.resize_for_display(overlay_img, max_display_width, max_display_height)

            # Display the crop overlay preview
            st.markdown("### Crop Preview")
            st.image(display_img, caption="Preview with crop overlay", use_container_width=False)

            # Save the crop parameters
            st.session_state.manual_crops[image_id] = crop_params

            # Create real-time preview of the edited image
            try:
                # Apply all edits to create the final image
                result = self.apply_image_edits(image, crop_params)
                
                # Display final edited image
                st.markdown("### Final Result")
                st.image(result, caption="Final edited image", width=300)

                # Add real-time preview in-picture
                # Draw annotation "here" in red with an arrow
                if 'preview_needs_update' in st.session_state and st.session_state.preview_needs_update:
                    st.markdown("### Live Preview in Poster")
                    st.image("here", caption="Real-time preview will appear here", width=300)
                    # (We'll use a placeholder initially, and update it after all edits)

                return result
                
            except Exception as e:
                st.error(f"Error applying edits: {e}")
                return image

    def extract_colors_from_image(self, image, n_colors=5):
        """Extract colors from image using clustering with usage information."""
        try:
            if not image:
                self.log_status("No image provided for color extraction, using default palette")
                default_colors = ['#FFFFFF', '#EEEEEE', '#CCCCCC', '#999999', '#666666']
                default_usage = {
                    '#FFFFFF': 'Background',
                    '#EEEEEE': 'Text',
                    '#CCCCCC': 'Headers',
                    '#999999': 'Accents',
                    '#666666': 'Secondary Text'
                }
                return default_colors, default_usage

            # Convert to RGB if needed
            if image.mode != 'RGB':
                image = image.convert('RGB')

            # Resize for processing
            image_small = image.resize((150, 150))

            # Convert to numpy array
            img_array = np.array(image_small)
            pixels = img_array.reshape(-1, 3)

            # Check if we have enough pixels
            if pixels.shape[0] < n_colors:
                self.log_status("Image too small for color extraction, using default palette")
                default_colors = ['#FFFFFF', '#EEEEEE', '#CCCCCC', '#999999', '#666666']
                usage_roles = ['Background', 'Text', 'Headers', 'Accents', 'Secondary Text']
                default_usage = {color: usage_roles[i] for i, color in enumerate(default_colors)}
                return default_colors, default_usage

            # Remove very similar pixels to avoid clustering noise
            unique_pixels, counts = np.unique(pixels, axis=0, return_counts=True)

            # Sample pixels more effectively
            if len(unique_pixels) > 2000:
                # If too many unique colors, sample based on frequency
                important_indices = np.argsort(counts)[-2000:]
                sampled_pixels = unique_pixels[important_indices]
            else:
                sampled_pixels = unique_pixels

            # Additional safety check
            if len(sampled_pixels) < n_colors:
                n_colors = len(sampled_pixels)

            # Perform K-means clustering
            kmeans = KMeans(n_clusters=n_colors, random_state=42, n_init=10)
            kmeans.fit(sampled_pixels)

            # Get color centers
            colors = []
            for center in kmeans.cluster_centers_:
                color = '#{:02x}{:02x}{:02x}'.format(
                    int(max(0, min(255, center[0]))),
                    int(max(0, min(255, center[1]))),
                    int(max(0, min(255, center[2])))
                )
                colors.append(color)

            # Sort colors by brightness - DESCENDING order (lightest first)
            def brightness(color):
                r, g, b = tuple(int(color[i:i+2], 16) for i in (1, 3, 5))
                return 0.299 * r + 0.587 * g + 0.114 * b

            colors.sort(key=brightness, reverse=True)  # Reverse to put lightest first

            # Ensure we have exactly 5 colors
            while len(colors) < 5:
                # Create variations of existing colors
                base_color = colors[len(colors) % len(colors)]
                r, g, b = tuple(int(base_color[i:i+2], 16) for i in (1, 3, 5))

                # Create a darker variation for additional colors
                r = max(0, r - 40)
                g = max(0, g - 40)
                b = max(0, b - 40)

                new_color = f'#{r:02x}{g:02x}{b:02x}'
                colors.append(new_color)

            # Limit to exactly 5 colors
            colors = colors[:5]

            # Create usage descriptions - now properly aligned with the brightness order
            color_usage = {}
            usage_roles = ['Background', 'Text', 'Headers', 'Accents', 'Secondary Text']

            for i, color in enumerate(colors):
                if i < len(usage_roles):
                    color_usage[color] = usage_roles[i]

            self.log_status(f"Extracted color palette with {len(colors)} colors")
            return colors, color_usage

        except Exception as e:
            self.log_status(f"Error extracting colors: {str(e)}")
            # Default colors - already in light to dark order
            default_colors = ['#FFFFFF', '#EEEEEE', '#CCCCCC', '#999999', '#666666']
            usage_roles = ['Background', 'Text', 'Headers', 'Accents', 'Secondary Text']
            default_usage = {color: usage_roles[i] for i, color in enumerate(default_colors)}
            return default_colors, default_usage

    def generate_content_with_gemini(self, elements, user_description=""):
        """Generate architectural content using Gemini API with robust error handling."""
        try:
            # Create context from elements
            element_summary = {}
            for elem in elements:
                elem_type = elem.get('class', elem.get('type', 'unknown'))
                element_summary[elem_type] = element_summary.get(elem_type, 0) + 1

            context = "This architectural project features: "
            for elem_type, count in element_summary.items():
                context += f"{count} {elem_type.replace('_', ' ')}, "
            context = context.rstrip(', ')
            
            # Add user description to context if provided
            if user_description and user_description.strip():
                context += f"\n\nProject description provided by the architect: {user_description.strip()}"
            
            content = {
                'title': '',
                'concept': '',
                'description': '',
                'info': ''
            }

            # Configure Gemini model
            try:
                self.log_status("Initializing Gemini model...")
                
                # Get available models first
                models = genai.list_models()
                gemini_models = [model.name for model in models if "gemini" in model.name]
                self.log_status(f"Available Gemini models: {gemini_models}")
                
                # Use the latest available Gemini model
                model_name = "gemini-1.5-pro" if "gemini-1.5-pro" in str(gemini_models) else gemini_models[0]
                self.log_status(f"Using model: {model_name}")
                
                # Set up the model
                model = genai.GenerativeModel(model_name)
                
                # Test the model with a simple prompt
                test_response = model.generate_content("Say 'API working'")
                
                if test_response:
                    self.log_status(f"✅ Gemini API test successful")
                else:
                    self.log_status("⚠️ Gemini API test failed with unclear response")
                    return self.get_fallback_content()
            except Exception as e:
                self.log_status(f"⚠️ Gemini API test error: {str(e)}")
                st.warning(f"Gemini API test error: {str(e)}. Using fallback content.")
                return self.get_fallback_content()

            # Generate project title with enhanced context
            title_prompt = f"""Create a compelling architectural project title.

            Context: {context}

            Requirements:
            - 2-4 words maximum (like "Urban Oasis" or "Vertical Forest")
            - Professional and memorable
            - Reflects the nature of the project
            - Should work well in large typography

            Provide only the title, nothing else."""


            # Generate concept statement
            concept_prompt = f"""Write a brief architectural concept statement.

            Context: {context}

            Requirements:
            - 1-2 sentences maximum
            - Captures the core design philosophy
            - Professional but inspiring language
            - Should feel like the project's mission statement

            Provide only the concept statement."""

            try:
                self.log_status("Generating concept...")
                concept_response = model.generate_content(concept_prompt)
                
                if concept_response:
                    concept_text = concept_response.text.strip()
                    content['concept'] = concept_text
                    self.log_status(f"Concept generated successfully")
                else:
                    self.log_status(f"⚠️ Concept generation error: empty response")
                    content['concept'] = "This project redefines architecture as an elevated landscape, where structure and terrain merge to challenge traditional urban ground planes."
            except Exception as e:
                self.log_status(f"⚠️ Concept generation exception: {str(e)}")
                content['concept'] = "This project redefines architecture as an elevated landscape, where structure and terrain merge to challenge traditional urban ground planes."

            # Generate description
            description_prompt = f"""Write a detailed architectural project description.

            Context: {context}

            Requirements:
            - 2-3 short paragraphs
            - Describe spatial qualities, materials, and user experience
            - Include technical aspects appropriate to the elements shown
            - Professional architectural language
            - Balance technical accuracy with accessibility

            Write the complete description."""

            try:
                self.log_status("Generating description...")
                desc_response = model.generate_content(description_prompt)
                
                if desc_response:
                    desc_text = desc_response.text.strip()
                    content['description'] = desc_text
                    self.log_status(f"Description generated successfully")
                else:
                    self.log_status(f"⚠️ Description generation error: empty response")
                    content['description'] = "An exploration of architecture as both infrastructure and environment, the design elevates public space into the air. Steel towers, walkable roofs, and planted surfaces form a network that unites movement, nature, and structure. The result is a hybrid landscape — a place where architecture transcends enclosure and becomes a connective, inhabitable system. Rooted in sustainability and openness, it invites continuous interaction between people and space. By reshaping how we experience circulation and gathering, the project offers a vision of architecture as active terrain — dynamic, inclusive, and adaptive."
            except Exception as e:
                self.log_status(f"⚠️ Description generation exception: {str(e)}")
                content['description'] = "An exploration of architecture as both infrastructure and environment, the design elevates public space into the air. Steel towers, walkable roofs, and planted surfaces form a network that unites movement, nature, and structure. The result is a hybrid landscape — a place where architecture transcends enclosure and becomes a connective, inhabitable system. Rooted in sustainability and openness, it invites continuous interaction between people and space. By reshaping how we experience circulation and gathering, the project offers a vision of architecture as active terrain — dynamic, inclusive, and adaptive."

            # Generate additional info
            info_prompt = f"""Create brief project information in a paragraph format.

            Context: {context}

            Requirements:
            - Write a continuous paragraph describing key project information
            - Include size, function, materials, sustainability features
            - Professional architectural language
            - Should be readable in a text block on the poster
            - About 3-4 sentences

            Write as a flowing paragraph, no bullet points."""

            try:
                self.log_status("Generating additional info...")
                info_response = model.generate_content(info_prompt)
                
                if info_response:
                    info_text = info_response.text.strip()
                    content['info'] = info_text
                    self.log_status(f"Additional info generated successfully")
                else:
                    self.log_status(f"⚠️ Info generation error: empty response")
                    content['info'] = "This mixed-use development features 45,000 square meters of sustainable architecture incorporating passive cooling systems, photovoltaic integration, and locally sourced materials. The design emphasizes vertical landscaping and community spaces while achieving LEED Platinum certification."
            except Exception as e:
                self.log_status(f"⚠️ Info generation exception: {str(e)}")
                content['info'] = "This mixed-use development features 45,000 square meters of sustainable architecture incorporating passive cooling systems, photovoltaic integration, and locally sourced materials. The design emphasizes vertical landscaping and community spaces while achieving LEED Platinum certification."

            # Log successful generation
            self.log_status(f"Successfully generated content with Gemini API")
            return content

        except Exception as e:
            self.log_status(f"⚠️ API connection error: {str(e)}")
            st.error(f"Could not connect to Gemini API: {str(e)}")
            return self.get_fallback_content()

    def get_fallback_content(self):
        """Get fallback content when API is not available."""
        return {
            'title': 'Architecture Beyond Boundaries',
            'concept': 'This project redefines architecture as an elevated landscape, where structure and terrain merge to challenge traditional urban ground planes.',
            'description': 'An exploration of architecture as both infrastructure and environment, the design elevates public space into the air. Steel towers, walkable roofs, and planted surfaces form a network that unites movement, nature, and structure. The result is a hybrid landscape — a place where architecture transcends enclosure and becomes a connective, inhabitable system. Rooted in sustainability and openness, it invites continuous interaction between people and space. By reshaping how we experience circulation and gathering, the project offers a vision of architecture as active terrain — dynamic, inclusive, and adaptive.',
            'info': 'This mixed-use development features 45,000 square meters of sustainable architecture incorporating passive cooling systems, photovoltaic integration, and locally sourced materials. The design emphasizes vertical landscaping and community spaces while achieving LEED Platinum certification.'
        }

    def run(self):
        """Main application interface."""
        st.title("🎨 Professional AI Architectural Poster Generator")
        st.markdown("""
        Create professional architectural posters with your designs.
        Upload your architectural elements, customize the layout, and generate
        a print-ready poster with AI-powered content.
        """)

        # Update preview when needed (real-time feedback)
        if 'preview_needs_update' in st.session_state and st.session_state.preview_needs_update:
            self.update_preview_poster()

        # Add annotation loading
        st.sidebar.header("Training Sample Configuration")

        # Path to annotations
        annotation_path = st.sidebar.text_input(
            "Path to Annotation Directory",
            value="./annotations",
            help="Directory containing XML annotation files"
        )

        if st.sidebar.button("Load Annotation Samples"):
            if self.parse_annotation_samples(annotation_path):
                st.sidebar.success(f"Loaded {len(self.annotation_samples)} samples")
            else:
                st.sidebar.error("Failed to load annotation samples")

        # Show loaded samples
        if hasattr(self, 'annotation_samples') and self.annotation_samples:
            st.sidebar.write(f"**Loaded Samples:** {len(self.annotation_samples)}")
            with st.sidebar.expander("Sample Details"):
                for i, sample in enumerate(self.annotation_samples[:5]):
                    st.sidebar.write(f"{i+1}. {sample['filename']} ({len(sample['objects'])} elements)")
                if len(self.annotation_samples) > 5:
                    st.sidebar.write(f"... and {len(self.annotation_samples) - 5} more")
        else:
            st.sidebar.warning("No annotation samples loaded yet")

        # Font selector
        st.sidebar.header("Typography Settings")
        
        # Font family selector
        selected_font = st.sidebar.selectbox(
            "Select Font Family",
            list(self.font_options.keys()),
            index=list(self.font_options.keys()).index(st.session_state.get('selected_font', 'Arial')),
            help="Choose a font family for your poster"
        )
        st.session_state.selected_font = selected_font
        
        # Font style selector
        if selected_font in self.font_options:
            available_styles = list(self.font_options[selected_font].keys())
        else:
            available_styles = ['Regular', 'Bold', 'Italic']
            
        selected_style = st.sidebar.selectbox(
            "Select Font Style",
            available_styles,
            index=available_styles.index(st.session_state.get('selected_font_style', 'Regular')) 
                  if st.session_state.get('selected_font_style', 'Regular') in available_styles 
                  else 0,
            help="Choose a font style"
        )
        st.session_state.selected_font_style = selected_style
        
        # Text effects
        st.sidebar.header("Text Effects")
        text_bold = st.sidebar.checkbox("Bold Text", value=st.session_state.get('text_bold', False))
        text_shadow = st.sidebar.checkbox("Text Shadow", value=st.session_state.get('text_shadow', False))
        text_outline = st.sidebar.checkbox("Text Outline", value=st.session_state.get('text_outline', False))
        
        # Update session state
        st.session_state.text_bold = text_bold
        st.session_state.text_shadow = text_shadow
        st.session_state.text_outline = text_outline

        # Status log display
        with st.sidebar.expander("Status Log", expanded=False):
            # Add controls to sort the logs
            sort_order = st.radio("Order", ["Newest First", "Oldest First"], horizontal=True)
            log_entries = st.session_state.status_log.copy()

            if sort_order == "Oldest First":
                # No change needed - already oldest to newest
                pass
            else:
                # Reverse to show newest first
                log_entries.reverse()

            for entry in log_entries:
                st.text(entry)

        # Create tabs for the main workflow
        tab1, tab2, tab3 = st.tabs(["1. Upload & Layout", "2. Content & Styling", "3. Final Poster"])

        with tab1:
            st.header("Upload Architectural Elements")
            st.markdown("""
            Upload individual architectural elements and select their type.
            The app will analyze these elements and create a professional layout.
            """)

            # Element upload
            uploaded_elements = st.file_uploader(
                "Upload Architectural Elements",
                type=['png', 'jpg', 'jpeg'],
                accept_multiple_files=True
            )

            if uploaded_elements:
                # Create two columns for elements and preview
                elements_col, preview_col = st.columns([1, 1])
                
                with elements_col:
                    st.subheader("Uploaded Elements")

                    # Display and categorize elements
                    element_data = []

                    for i, file in enumerate(uploaded_elements):
                        # Create a unique ID for this element
                        element_id = f"elem_{i}_{file.name.replace(' ', '_')}"

                        # Open the image
                        image = Image.open(file)

                        with st.expander(f"Edit {file.name}", expanded=False):
                            # Element type selector
                            element_type = st.selectbox(
                                f"Type for {file.name}",
                                ['3d_shots', 'plans', 'elevations', 'sections', 'site_plan', 'sketch', 'collage',
                                'logo', 'title', 'intro', 'concept', 'texts'],
                                key=f"type_{i}"
                            )

                            # Enhanced image editing interface
                            st.subheader(f"Edit {file.name}")
                            edited_image = self.advanced_image_editor(image, element_id)

                            # Store edited element data
                            element_data.append({
                                'image': image,  # Store original image
                                'analyzed_image': edited_image,  # Store edited version
                                'type': element_type,
                                'filename': file.name,
                                'id': element_id
                            })

                    # Store element data in session state
                    st.session_state.element_data = element_data

                    # Show all elements in a grid view
                    st.subheader("All Elements")

                    # Arrange elements in rows of 2 instead of 3 (narrower column)
                    cols_per_row = 2
                    num_elements = len(element_data)

                    for row_start in range(0, num_elements, cols_per_row):
                        cols = st.columns(cols_per_row)
                        for col_idx, elem_idx in enumerate(range(row_start, min(row_start + cols_per_row, num_elements))):
                            elem = element_data[elem_idx]
                            with cols[col_idx]:
                                st.image(elem['analyzed_image'], caption=f"{elem['type']}: {elem['filename']}", use_container_width=True)

                    # Generate poster layout button
                    if st.button("🎨 Generate Poster Layout"):
                        if not self.annotation_samples:
                            # Try to load samples automatically
                            if annotation_path and os.path.exists(annotation_path):
                                if self.parse_annotation_samples(annotation_path):
                                    self.log_status(f"Auto-loaded {len(self.annotation_samples)} samples")
                            else:
                                self.log_status("No annotation samples available. Using fallback layout.")

                        # Generate color palette from the first image
                        with st.spinner("Generating color palette..."):
                            colors, color_usage = self.extract_colors_from_image(element_data[0]['image'])
                            st.session_state.color_palette = colors
                            st.session_state.color_usage = color_usage

                        # Create base layout (without content)
                        with st.spinner("Creating poster layout..."):
                            # Create elements with the analyzed images
                            elements_for_layout = [{
                                'image': e['analyzed_image'],
                                'type': e['type'],
                                'filename': e['filename'],
                                'id': e['id']
                            } for e in element_data]

                            # Create empty content for now
                            empty_content = {
                                'title': '',
                                'concept': '',
                                'description': '',
                                'info': ''
                            }

                            poster, layout, format_choice = self.create_professional_poster(
                                elements_for_layout,
                                empty_content,
                                st.session_state.color_palette,
                                selected_font
                            )

                            # Save the processed poster and layout
                            st.session_state.processed_poster = poster
                            st.session_state.current_layout = layout

                        self.log_status("Layout generated! Ready for content customization.")
                        st.success("Layout generated! Go to the 'Content & Styling' tab to customize content.")

                # Real-time preview column
                with preview_col:
                    st.subheader("Real-time Layout Preview")
                    
                    # Show real-time preview if available 
                    if 'current_preview' in st.session_state and st.session_state.current_preview:
                        preview = st.session_state.current_preview
                        preview_width = 400  # Slightly smaller to fit in column
                        scale_factor = preview_width / preview.width
                        preview_height = int(preview.height * scale_factor)
                        display_preview = preview.resize((preview_width, preview_height), Image.LANCZOS)
                        st.image(display_preview, caption="Live Preview (Updates as you edit)", use_container_width=True)
                        
                        # Add info text about real-time updates
                        st.info("This preview updates automatically as you edit images. No need to click any buttons to see changes.")
                        
                        # Show button to generate full layout if needed
                        st.write("Happy with your edits? Generate the full layout:")
                    elif 'processed_poster' in st.session_state and st.session_state.processed_poster:
                        # If there's a generated layout but no real-time preview yet
                        poster = st.session_state.processed_poster
                        preview_width = 400
                        scale_factor = preview_width / poster.width
                        preview_height = int(poster.height * scale_factor)
                        preview = poster.resize((preview_width, preview_height), Image.LANCZOS)
                        st.image(preview, caption="Generated Layout", use_container_width=True)
                    else:
                        # If no preview is available yet
                        st.markdown("""
                        ### Preview will appear here
                        
                        Edit your elements to see a real-time preview of how they'll appear in the poster.
                        
                        The preview updates automatically as you make changes.
                        """)
                        
                        # Create a placeholder with a light border
                        st.markdown("""
                        <div style="border: 2px dashed #cccccc; border-radius: 5px; height: 500px; 
                        display: flex; align-items: center; justify-content: center; text-align: center;">
                        <div style="color: #888888;">
                        <p>Real-time preview will appear here once you've edited elements</p>
                        </div>
                        </div>
                        """, unsafe_allow_html=True)
                    
                    # Add jump to content styling button
                    if 'processed_poster' in st.session_state and st.session_state.processed_poster:
                        st.markdown("### Next Steps")
                        st.markdown("Once you're happy with the layout, move to the Content & Styling tab to add text and customize colors.")

            with tab2:
                st.header("Content & Styling")
                
                # Check if we have a poster to work with
                if 'processed_poster' not in st.session_state or st.session_state.processed_poster is None:
                    st.warning("Please generate a poster layout in the 'Upload & Layout' tab first.")
                else:
                    # Add the project description field here - before any content generation
                    st.subheader("Project Information")
                    project_description = st.text_area(
                        "Project Description (Optional)",
                        value=st.session_state.get('project_description', ''),
                        height=100,
                        key="project_description",
                        help="Enter a brief description of your project to improve the AI-generated content"
                    )
                    
                    
                    # Generate initial content if needed
                    if 'generated_content' not in st.session_state or not st.session_state.generated_content:
                        # Show content generation options
                        if st.button("🧙‍♂️ Generate Content with AI"):
                            with st.spinner("Generating content..."):
                                elements = [{'class': elem['type']} for elem in st.session_state.element_data]
                                
                                # Use the project description we just collected above
                                content = self.generate_content_with_gemini(elements, project_description) 
                                
                                # Save the project description as part of the generated content
                                if project_description:
                                    content['project_description'] = project_description
                                    
                                st.session_state.generated_content = content
                                self.log_status("AI content generated for poster")
                            st.success("Content generated!")

                    # Show color palette editing
                    if 'color_palette' in st.session_state and st.session_state.color_palette:
                        with st.expander("🎨 Edit Color Palette", expanded=True):
                            edited_colors = self.show_color_editor(
                                st.session_state.color_palette,
                                st.session_state.get('color_usage', {})
                            )

                            if st.button("💾 Save Color Changes"):
                                st.session_state.color_palette = edited_colors
                                # Update color usage with new colors
                                new_usage = {}
                                for i, color in enumerate(edited_colors):
                                    old_color = st.session_state.color_palette[i] if i < len(st.session_state.color_palette) else None
                                    if old_color and old_color in st.session_state.color_usage:
                                        new_usage[color] = st.session_state.color_usage[old_color]
                                    else:
                                        new_usage[color] = ['Background', 'Text', 'Headers', 'Accents', 'Secondary Text', 'Borders'][i]
                                st.session_state.color_usage = new_usage
                                self.log_status("Color palette updated")
                                st.success("Colors updated!")

                    # Show content editing if available
                    if 'generated_content' in st.session_state:
                        with st.expander("📝 Edit Content", expanded=True):
                            # Show the content editor
                            edited_content = self.show_content_editor(st.session_state.generated_content)

                            # Update button
                            if st.button("💾 Save Content"):
                                st.session_state.edited_content = edited_content
                                self.log_status("Content updated and saved")
                                st.success("Content updated!")

                    # Content placement
                    with st.expander("🎯 Content Placement", expanded=True):
                        if st.session_state.current_layout:
                            # Create preview poster for placement
                            poster_preview = st.session_state.processed_poster.copy()

                            # Create fixed-size preview
                            preview_width = 600
                            scale_factor = preview_width / poster_preview.width
                            preview_height = int(poster_preview.height * scale_factor)
                            display_poster = poster_preview.resize((preview_width, preview_height), Image.LANCZOS)

                            # Display the fixed-size poster image
                            st.image(display_poster, caption="Base Poster Layout", use_container_width=False)

                            # Use custom placement controls
                            col1, col2 = st.columns(2)

                            with col1:
                                st.markdown("### Title Placement and Sizing")
                                # Title position
                                title_x = st.slider("Title X position", 0, poster_preview.width, 20, step=10, key="title_x")
                                title_y = st.slider("Title Y position", 0, poster_preview.height, 20, step=10, key="title_y")
                                title_width = st.slider("Title width", 100, poster_preview.width-title_x, min(600, poster_preview.width-title_x), step=10, key="title_width")
                                title_height = st.slider("Title height", 50, 200, 120, step=10, key="title_height")

                                # Title size factor
                                title_size_factor = st.slider(
                                    "Title Size Factor",
                                    min_value=1.0,
                                    max_value=3.0,
                                    value=st.session_state.get('title_size_factor', 1.5),
                                    step=0.1,
                                    key="title_size_adjustment"
                                )
                                st.session_state.title_size_factor = title_size_factor

                                # Create custom title zone
                                custom_title_zone = {
                                    'type': 'title',
                                    'x': title_x,
                                    'y': title_y,
                                    'width': title_width,
                                    'height': title_height,
                                    'custom': True
                                }

                                st.markdown("### Concept Placement and Sizing")
                                # Concept position
                                concept_x = st.slider("Concept X position", 0, poster_preview.width, 20, step=10, key="concept_x")
                                concept_y = st.slider("Concept Y position", 0, poster_preview.height, 150, step=10, key="concept_y")
                                concept_width = st.slider("Concept width", 100, poster_preview.width-concept_x, min(500, poster_preview.width-concept_x), step=10, key="concept_width")
                                concept_height = st.slider("Concept height", 50, 300, 100, step=10, key="concept_height")

                                # Concept size factor
                                concept_size_factor = st.slider(
                                    "Concept Size Factor",
                                    min_value=0.8,
                                    max_value=2.0,
                                    value=1.0,
                                    step=0.1,
                                    key="concept_size_adjustment"
                                )
                                st.session_state.concept_size_factor = concept_size_factor

                                # Create custom concept zone
                                custom_concept_zone = {
                                    'type': 'concept',
                                    'x': concept_x,
                                    'y': concept_y,
                                    'width': concept_width,
                                    'height': concept_height,
                                    'custom': True,
                                    'size_factor': concept_size_factor
                                }

                            with col2:
                                st.markdown("### Description Placement and Sizing")
                                # Description position
                                text_x = st.slider("Description X position", 0, poster_preview.width, 20, step=10, key="text_x")
                                text_y = st.slider("Description Y position", 0, poster_preview.height, poster_preview.height-300, step=10, key="text_y")
                                text_width = st.slider("Description width", 100, poster_preview.width-text_x, min(600, poster_preview.width-text_x), step=10, key="text_width")
                                text_height = st.slider("Description height", 50, 500, 200, step=10, key="text_height")

                                # Description size factor
                                desc_size_factor = st.slider(
                                    "Description Size Factor",
                                    min_value=0.8,
                                    max_value=2.0,
                                    value=1.0,
                                    step=0.1,
                                    key="desc_size_adjustment"
                                )
                                st.session_state.desc_size_factor = desc_size_factor

                                # Create custom text zone
                                custom_text_zone = {
                                    'type': 'description',
                                    'x': text_x,
                                    'y': text_y,
                                    'width': text_width,
                                    'height': text_height,
                                    'custom': True,
                                    'size_factor': desc_size_factor
                                }

                                st.markdown("### Additional Text Placement and Sizing")
                                additional_text_enabled = st.checkbox("Add Additional Text", value=True, key="additional_text_enabled")

                                if additional_text_enabled:
                                    # Additional text position
                                    add_x = st.slider("Additional Text X position", 0, poster_preview.width, poster_preview.width//2, step=10, key="add_x")
                                    add_y = st.slider("Additional Text Y position", 0, poster_preview.height, poster_preview.height-150, step=10, key="add_y")
                                    add_width = st.slider("Additional Text width", 100, poster_preview.width-add_x, min(400, poster_preview.width-add_x), step=10, key="add_width")
                                    add_height = st.slider("Additional Text height", 50, 300, 100, step=10, key="add_height")

                                    # Additional text size factor
                                    add_size_factor = st.slider(
                                        "Additional Text Size Factor",
                                        min_value=0.8,
                                        max_value=2.0,
                                        value=1.0,
                                        step=0.1,
                                        key="add_size_adjustment"
                                    )
                                    st.session_state.add_size_factor = add_size_factor

                                    # Create custom additional text zone
                                    custom_additional_zone = {
                                        'type': 'additional_text',
                                        'x': add_x,
                                        'y': add_y,
                                        'width': add_width,
                                        'height': add_height,
                                        'custom': True,
                                        'size_factor': add_size_factor
                                    }
                                else:
                                    custom_additional_zone = None

                            # Store the placement info
                            placement = {
                                'title': custom_title_zone,
                                'concept': custom_concept_zone,
                                'description': custom_text_zone
                            }

                            if additional_text_enabled and 'custom_additional_zone' in locals():
                                placement['additional_text'] = custom_additional_zone

                            # Preview the placement
                            if st.button("👁️ Preview Placement"):
                                # Get the content to use
                                content_to_use = st.session_state.get('edited_content', st.session_state.get('generated_content', {}))

                                # Save placement
                                st.session_state.content_placement = placement

                                # Generate preview with content placed
                                with st.spinner("Generating preview..."):
                                    preview_poster = self.place_content_on_poster(
                                        st.session_state.processed_poster,
                                        content_to_use,
                                        placement,
                                        st.session_state.color_palette,
                                        st.session_state.color_palette[0] if st.session_state.color_palette else '#FFFFFF',
                                        selected_font
                                    )
                                    st.session_state.preview_poster = preview_poster
                                    self.log_status("Preview generated with custom content placement")

                                # Show preview with fixed size
                                preview_width = 600
                                scale_factor = preview_width / preview_poster.width
                                preview_height = int(preview_poster.height * scale_factor)
                                preview = preview_poster.resize((preview_width, preview_height), Image.LANCZOS)
                                st.image(preview, caption="Preview with Content Placement", use_container_width=False)
                        else:
                            st.warning("Please generate a poster layout first.")

            with tab3:
                st.header("Final Poster")

                # Generate final poster
                if 'preview_poster' in st.session_state and st.session_state.preview_poster is not None:
                    # Use fixed small size for display
                    poster = st.session_state.preview_poster

                    # Create small preview for display
                    preview_width = 600
                    scale_factor = preview_width / poster.width
                    preview_height = int(poster.height * scale_factor)
                    preview = poster.resize((preview_width, preview_height), Image.LANCZOS)

                    # Show the preview at fixed size
                    st.image(preview, caption="Final Poster", use_container_width=False)

                    # Download option - use full resolution for download
                    buf = io.BytesIO()
                    poster.save(buf, format='PNG', quality=95)
                    buf.seek(0)

                    st.download_button(
                        label=f"⬇️ Download Full Resolution Poster",
                        data=buf.getvalue(),
                        file_name=f"architectural_poster_{datetime.now().strftime('%Y%m%d_%H%M%S')}.png",
                        mime="image/png"
                    )

                    # Download as JPEG option
                    jpeg_buf = io.BytesIO()
                    poster.convert('RGB').save(jpeg_buf, format='JPEG', quality=95)
                    jpeg_buf.seek(0)

                    st.download_button(
                        label="⬇️ Download as JPEG",
                        data=jpeg_buf.getvalue(),
                        file_name=f"architectural_poster_{datetime.now().strftime('%Y%m%d_%H%M%S')}.jpg",
                        mime="image/jpeg"
                    )

                    # Regenerate with different layout
                    if st.button("🔄 Generate New Variation"):
                        with st.spinner("Creating new professional variation..."):
                            # Get the content to use
                            content_to_use = st.session_state.get('edited_content', st.session_state.get('generated_content', {}))

                            # Create a new layout
                            elements_for_layout = [{
                                'image': e['analyzed_image'],
                                'type': e['type'],
                                'filename': e['filename'],
                                'id': e['id']
                            } for e in st.session_state.element_data]

                            variation_poster, variation_layout, variation_format = self.create_professional_poster(
                                elements_for_layout,
                                content_to_use,
                                st.session_state.color_palette,
                                selected_font
                            )

                            # Save the new layout
                            st.session_state.current_layout = variation_layout
                            st.session_state.processed_poster = variation_poster
                            self.log_status("Generated new layout variation")

                            # Generate preview with content placed using the previous placement
                            if 'content_placement' in st.session_state and st.session_state.content_placement:
                                # Place content on new layout
                                final_poster = self.place_content_on_poster(
                                    variation_poster,
                                    content_to_use,
                                    st.session_state.content_placement,
                                    st.session_state.color_palette,
                                    st.session_state.color_palette[0] if st.session_state.color_palette else '#FFFFFF',
                                    selected_font
                                )
                                st.session_state.preview_poster = final_poster

                                # Show the variation with fixed size
                                preview_width = 600
                                scale_factor = preview_width / final_poster.width
                                preview_height = int(final_poster.height * scale_factor)
                                preview = final_poster.resize((preview_width, preview_height), Image.LANCZOS)

                                st.subheader("New Variation")
                                st.image(preview, caption="New Poster Variation", use_container_width=False)

                                # Download variation
                                var_buf = io.BytesIO()
                                final_poster.save(var_buf, format='PNG', quality=95)
                                var_buf.seek(0)

                                st.download_button(
                                    label="⬇️ Download Full Resolution Variation",
                                    data=var_buf.getvalue(),
                                    file_name=f"variation_poster_{datetime.now().strftime('%Y%m%d_%H%M%S')}.png",
                                    mime="image/png"
                                )
                            else:
                                # Just show the base layout with fixed size
                                preview_width = 600
                                scale_factor = preview_width / variation_poster.width
                                preview_height = int(variation_poster.height * scale_factor)
                                preview = variation_poster.resize((preview_width, preview_height), Image.LANCZOS)

                                st.subheader("New Variation (Base Layout)")
                                st.image(preview, caption="New Base Layout (Content Placement Required)", use_container_width=False)
                                st.info("Please go to the 'Content & Styling' tab to place content on this new layout.")
                else:
                    if 'processed_poster' in st.session_state and st.session_state.processed_poster is not None:
                        # We have a layout but no content placement yet
                        st.warning("Please go to the 'Content & Styling' tab to add and place content on your poster.")

                        # Show a small fixed-size preview
                        preview_width = 600
                        preview_height = int(st.session_state.processed_poster.height * (preview_width / st.session_state.processed_poster.width))
                        preview = st.session_state.processed_poster.resize((preview_width, preview_height), Image.LANCZOS)

                        st.image(preview, caption="Base Poster Layout (Content Required)", use_container_width=False)
                    else:
                        st.info("Please complete steps 1 and 2 to generate your final poster.")
                        st.markdown("""
                        1. Upload architectural elements and generate a layout
                        2. Add and place content on your poster
                        3. Download your final professional poster
                        """)

    # Methods for creating and managing poster layouts
    def update_preview_poster(self):
        """Update the poster preview in real-time when edits are made."""
        try:
            if 'element_data' not in st.session_state or not st.session_state.element_data:
                self.log_status("No element data available for preview")
                return
                
            # Get the last edited element
            last_element_id = st.session_state.last_edited_element_id
            
            self.log_status(f"Updating preview for element: {last_element_id}")
            
            # Create elements for layout based on current edited state
            elements_for_preview = []
            for e in st.session_state.element_data:
                element_id = e['id']
                
                # Apply the most recent edits to the element that was changed
                if element_id == last_element_id and element_id in st.session_state.manual_crops:
                    # Apply edits to the image
                    crop_params = st.session_state.manual_crops[element_id]
                    edited_image = self.apply_image_edits(e['image'], crop_params)
                    
                    elements_for_preview.append({
                        'image': edited_image,
                        'type': e['type'],
                        'filename': e['filename'],
                        'id': element_id
                    })
                else:
                    # Use the existing analyzed image for other elements
                    elements_for_preview.append({
                        'image': e['analyzed_image'],
                        'type': e['type'],
                        'filename': e['filename'],
                        'id': e['id']
                    })
            
            # Generate empty content for layout preview
            empty_content = {
                'title': '',
                'concept': '',
                'description': '',
                'info': ''
            }
            
            # Use current color palette or default
            color_palette = st.session_state.get('color_palette', ['#FFFFFF', '#EEEEEE', '#CCCCCC', '#999999'])
            
            # Create a low-resolution preview for faster rendering
            preview_poster, preview_layout, _ = self.create_professional_poster(
                elements_for_preview,
                empty_content,
                color_palette,
                st.session_state.get('selected_font', 'Josefin Sans'),
                preview_mode=True
            )
            
            # Store preview in session state
            st.session_state.current_preview = preview_poster
            st.session_state.preview_needs_update = False
            
            self.log_status("Real-time preview updated successfully")
            
        except Exception as e:
            self.log_status(f"Error updating preview: {str(e)}")
            import traceback
            self.log_status(traceback.format_exc())

    def show_content_editor(self, generated_content):
        """Show editable content interface."""
        st.subheader("Edit Content")

        # Add project description field at the top
        project_description = st.text_area(
            "Project Description (Optional)",
            value=generated_content.get('project_description', '').strip(),
            height=100,
            key="edit_project_description",
            help="Enter a brief description of your project to improve the AI-generated content"
        )
        # Create layout with columns
        col1, col2 = st.columns(2)

        with col1:
            st.markdown("**Title**")
            title = st.text_input(
                "Project Title",
                value=generated_content.get('title', '').strip(),
                max_chars=50,
                key="edit_title"
            )

            st.markdown("**Concept**")
            concept = st.text_area(
                "Concept Statement",
                value=generated_content.get('concept', '').strip(),
                height=150,
                key="edit_concept",
                help="Use line breaks to format your concept text"
            )

        with col2:
            st.markdown("**Description**")
            description = st.text_area(
                "Project Description",
                value=generated_content.get('description', '').strip(),
                height=200,
                key="edit_description",
                help="Use line breaks to format your description text"
            )

            # Add optional additional text field
            st.markdown("**Additional Text (Optional)**")
            additional_text = st.text_area(
                "Additional Information",
                value=generated_content.get('additional_text', '').strip(),
                height=100,
                key="edit_additional_text",
                help="Optional additional text for your poster"
            )

        # Text style options
        st.subheader("Text Style Options")
        style_cols = st.columns(4)
        
        with style_cols[0]:
            # Font selection
            selected_font = st.selectbox(
                "Font Family",
                list(self.font_options.keys()),
                index=list(self.font_options.keys()).index(st.session_state.get('selected_font', 'Arial')),
                key="font_selector"
            )
            
            # Update session state
            st.session_state.selected_font = selected_font
            
        with style_cols[1]:
            # Font style selection
            if selected_font in self.font_options:
                available_styles = list(self.font_options[selected_font].keys())
            else:
                available_styles = ['Regular', 'Bold', 'Italic']
                
            selected_style = st.selectbox(
                "Font Style",
                available_styles,
                index=available_styles.index(st.session_state.get('selected_font_style', 'Regular')) 
                      if st.session_state.get('selected_font_style', 'Regular') in available_styles 
                      else 0,
                key="font_style_selector"
            )
            
            # Update session state
            st.session_state.selected_font_style = selected_style
            
        with style_cols[2]:
            # Text effects
            st.markdown("**Text Effects**")
            use_bold = st.checkbox("Bold", value=st.session_state.get('text_bold', False), key="use_bold")
            use_shadow = st.checkbox("Shadow", value=st.session_state.get('text_shadow', False), key="use_shadow")
            
            # Update session state
            st.session_state.text_bold = use_bold
            st.session_state.text_shadow = use_shadow
            
        with style_cols[3]:
            # More text effects
            st.markdown("**More Effects**")
            use_outline = st.checkbox("Outline", value=st.session_state.get('text_outline', False), key="use_outline")
            
            # Update session state
            st.session_state.text_outline = use_outline
        
        # Size factors for different text elements
        st.subheader("Text Size Factors")
        size_cols = st.columns(3)
        
        with size_cols[0]:
            # Title size factor
            title_size_factor = st.slider(
                "Title Size Factor",
                min_value=1.0,
                max_value=5.0,
                value=st.session_state.get('title_size_factor', 3.0),
                step=0.1,
                key="title_size_factor_slider"
            )
            
            # Update session state
            st.session_state.title_size_factor = title_size_factor
            
        with size_cols[1]:
            # Concept size factor
            concept_size_factor = st.slider(
                "Concept Size Factor",
                min_value=1.0,
                max_value=5.0,
                value=st.session_state.get('concept_size_factor', 2.0),
                step=0.1,
                key="concept_size_factor_slider"
            )
            
            # Update session state
            st.session_state.concept_size_factor = concept_size_factor
            
        with size_cols[2]:
            # Description size factor
            desc_size_factor = st.slider(
                "Description Size Factor",
                min_value=1.0,
                max_value=5.0,
                value=st.session_state.get('desc_size_factor', 1.5),
                step=0.1,
                key="desc_size_factor_slider"
            )
            
            # Update session state
            st.session_state.desc_size_factor = desc_size_factor

        # Color options for text elements
        st.subheader("Text Color Options")
        color_cols = st.columns(4)

        with color_cols[0]:
            st.markdown("**Title Color**")
            title_color = st.color_picker(
                "Pick title color",
                value="#333333",
                key="title_color"
            )

        with color_cols[1]:
            st.markdown("**Concept Color**")
            concept_color = st.color_picker(
                "Pick concept color",
                value="#555555",
                key="concept_color"
            )

        with color_cols[2]:
            st.markdown("**Description Color**")
            description_color = st.color_picker(
                "Pick description color",
                value="#444444",
                key="description_color"
            )

        with color_cols[3]:
            st.markdown("**Additional Text Color**")
            additional_color = st.color_picker(
                "Pick additional text color",
                value="#666666",
                key="additional_color"
            )

        # Return the edited content and color settings
        return {
            'title': title.upper(),
            'concept': concept,
            'description': description,
            'additional_text': additional_text,
            'project_description': project_description,  # Include project description
            'title_color': title_color,
            'concept_color': concept_color,
            'description_color': description_color,
            'additional_color': additional_color
        }

    def show_color_editor(self, colors, color_usage):
        """Show editable color palette interface with role descriptions."""
        st.subheader("Edit Color Palette")

        # Force exactly 4 colors - this ensures no "Accents" appear
        colors = colors[:4]

        # Ensure we have the right categories
        usage_roles = ['Background', 'Text', 'Headers', 'Secondary Text']
        for i, color in enumerate(colors):
            if i < len(usage_roles):
                color_usage[color] = usage_roles[i]

        # Create columns for color editing
        cols = st.columns(4)  # Fixed 4 columns for 4 colors

        edited_colors = []
        for i, color in enumerate(colors):
            with cols[i]:
                usage = usage_roles[i]  # Use our defined roles instead of what's in color_usage
                st.markdown(f"**{usage}**")

                # Create color swatch
                st.markdown(f"""
                <div style="background-color: {color}; height: 60px; width: 100%; border-radius: 5px; margin-bottom: 10px;"></div>
                """, unsafe_allow_html=True)

                # Color picker
                new_color = st.color_picker(
                    "",
                    value=color,
                    key=f"color_{i}"
                )
                edited_colors.append(new_color)

                # Show hex code
                st.code(new_color)

        # Show color role descriptions
        st.markdown("### Color Roles in Your Poster")
        st.write("• **Background**: Main poster background")
        st.write("• **Text**: Primary text color")
        st.write("• **Headers**: Title and section headers")
        st.write("• **Secondary Text**: Descriptions and info")

        return edited_colors

    def extract_background_from_sections_elevations(self, elements):
        """Extract background colors specifically from sections and elevations."""
        section_colors = []
        elevation_colors = []
        other_colors = []

        for elem in elements:
            if elem.get('image'):
                element_type = elem.get('type', 'unknown').lower()

                # Get edge colors from this image
                edge_colors = self.get_edge_colors(elem['image'])

                # Store colors based on element type
                if 'section' in element_type:
                    section_colors.extend(edge_colors)
                    self.log_status(f"Extracted {len(edge_colors)} colors from section")
                elif 'elevation' in element_type:
                    elevation_colors.extend(edge_colors)
                    self.log_status(f"Extracted {len(edge_colors)} colors from elevation")
                else:
                    other_colors.extend(edge_colors)

        # Store in session state for future use
        st.session_state.section_background_colors = section_colors
        st.session_state.elevation_background_colors = elevation_colors

        # Prioritize sections and elevations for background color
        if section_colors:
            dominant_color = self.find_dominant_color(section_colors)
            self.log_status(f"Using section background color: {dominant_color}")
            return dominant_color
        elif elevation_colors:
            dominant_color = self.find_dominant_color(elevation_colors)
            self.log_status(f"Using elevation background color: {dominant_color}")
            return dominant_color
        elif other_colors:
            dominant_color = self.find_dominant_color(other_colors)
            self.log_status(f"Using fallback background color: {dominant_color}")
            return dominant_color
        else:
            self.log_status("No background colors found, using white")
            return '#FFFFFF'

    def find_dominant_color(self, colors):
        """Find the dominant color from a list of colors."""
        if not colors:
            return '#FFFFFF'

        try:
            # Convert to numpy array
            color_array = np.array(colors)

            # Cluster colors
            kmeans = KMeans(n_clusters=1, random_state=42, n_init=10)
            kmeans.fit(color_array)

            # Get the dominant color
            center = kmeans.cluster_centers_[0]

            # Convert to hex
            hex_color = '#{:02x}{:02x}{:02x}'.format(
                int(max(0, min(255, center[0]))),
                int(max(0, min(255, center[1]))),
                int(max(0, min(255, center[2])))
            )

            return hex_color

        except Exception as e:
            self.log_status(f"Error finding dominant color: {str(e)}")
            return '#FFFFFF'

    def get_edge_colors(self, image):
        """Get colors from the edges of an image (likely background)."""
        try:
            if image.mode != 'RGB':
                image = image.convert('RGB')

            # Convert to numpy array
            img_array = np.array(image)
            height, width = img_array.shape[:2]

            edge_pixels = []

            # Sample edge pixels - use a thicker edge for architectural drawings
            edge_width = max(5, min(width // 15, height // 15))

            # Top and bottom edges
            edge_pixels.extend(img_array[:edge_width, :].reshape(-1, 3))
            edge_pixels.extend(img_array[-edge_width:, :].reshape(-1, 3))

            # Left and right edges
            edge_pixels.extend(img_array[:, :edge_width].reshape(-1, 3))
            edge_pixels.extend(img_array[:, -edge_width:].reshape(-1, 3))

            # Filter out black and very dark colors (common in architectural drawings)
            filtered_pixels = []
            for pixel in edge_pixels:
                # Skip black/near-black pixels (often drawing lines)
                if sum(pixel) > 120:  # Threshold to exclude very dark colors
                    filtered_pixels.append(pixel)

            # If we filtered too aggressively and have too few pixels, use the original set
            if len(filtered_pixels) < 100 and len(edge_pixels) > 100:
                return edge_pixels
            elif len(filtered_pixels) < 10:
                # If we have almost no pixels even in the original, return white
                return [[255, 255, 255]]
            else:
                return filtered_pixels

        except Exception as e:
            self.log_status(f"Error getting edge colors: {str(e)}")
            return [[255, 255, 255]]

    def create_professional_poster(self, elements, content, color_palette, selected_font='Josefin Sans', preview_mode=False):
        """Create a professional poster using layout from training samples."""
        try:
            # Define standard A1 dimensions
            dimensions = (840, 1188)  # Standard A1 dimensions (reduced from original)

            # Detect background color specifically from sections and elevations
            background_color = self.extract_background_from_sections_elevations(elements)

            # Find best matching layout from training samples
            layout = None

            # Check if samples are available
            self.log_status(f"Looking for layout from {len(self.annotation_samples)} samples")

            if self.annotation_samples and len(self.annotation_samples) > 0:
                best_sample = self.find_best_matching_layout(elements)
                if best_sample:
                    layout = self.create_layout_from_sample(best_sample, dimensions, elements)
                    self.log_status(f"Using layout from sample: {best_sample['filename']}")
                else:
                    # Use first available sample if no perfect match
                    sample_to_use = self.annotation_samples[0]
                    layout = self.create_layout_from_sample(sample_to_use, dimensions, elements)
                    self.log_status(f"Using first available sample: {sample_to_use['filename']}")
            else:
                self.log_status("No annotation samples available, using fallback layout")
                layout = self.create_simple_fallback_layout(elements, dimensions)

            # Save current layout for content placement
            st.session_state.current_layout = layout

            # Create poster with dynamic background color
            poster = self.assemble_professional_poster(layout, elements, content, color_palette, dimensions, background_color, selected_font)

            # Save the processed poster for content placement
            st.session_state.processed_poster = poster

            return poster, layout, "A1"  # Always using A1 format now

        except Exception as e:
            self.log_status(f"Error creating poster: {str(e)}")
            import traceback
            self.log_status(traceback.format_exc())
            # Return a simple fallback
            width, height = (840, 1188)  # Reduced dimensions
            poster = Image.new('RGB', (width, height), '#FFFFFF')
            return poster, {'paradigm': 'error'}, 'Fallback'

    def find_best_matching_layout(self, elements):
        """Find the best matching layout from training samples."""
        if not self.annotation_samples:
            return None

        # Count element types in uploaded elements
        element_counts = {}
        for elem in elements:
            elem_type = elem.get('type', elem.get('class', 'unknown'))
            element_counts[elem_type] = element_counts.get(elem_type, 0) + 1

        # Score each annotation sample based on element similarity
        best_sample = None
        best_score = -1

        for sample in self.annotation_samples:
            score = 0
            sample_counts = {}

            # Count elements in sample
            for obj in sample['objects']:
                obj_type = obj['type']
                sample_counts[obj_type] = sample_counts.get(obj_type, 0) + 1

            # Calculate similarity score
            for elem_type, count in element_counts.items():
                if elem_type in sample_counts:
                    score += min(count, sample_counts[elem_type])

            # Normalize by total elements
            total_elements = sum(element_counts.values())
            total_sample_elements = sum(sample_counts.values())

            if total_elements > 0 and total_sample_elements > 0:
                normalized_score = score / min(total_elements, total_sample_elements)
                if normalized_score > best_score:
                    best_score = normalized_score
                    best_sample = sample

        return best_sample

    def create_layout_from_sample(self, sample, target_dimensions, elements):
        """Create layout based on a sample annotation with better text placement."""
        target_width, target_height = target_dimensions
        sample_width = sample['width']
        sample_height = sample['height']

        # Calculate scaling factors
        width_scale = target_width / sample_width
        height_scale = target_height / sample_height

        # Create zones based on sample
        zones = []
        element_map = {}
        element_queue = []

        # Create a map of element types to actual elements
        for elem in elements:
            elem_type = elem.get('type', elem.get('class', 'unknown'))
            element_queue.append({'element': elem, 'type': elem_type})

        # Create zones for each object in the sample
        for obj in sample['objects']:
            obj_type = obj['type']

            # Find matching element or create text zone
            matched_element = None
            for i, item in enumerate(element_queue):
                if item['type'] == obj_type:
                    matched_element = item['element']
                    element_queue.pop(i)
                    break

            # Apply position offsets if available
            # Find if there is a corresponding element with position data
            element_id = None
            if matched_element and 'id' in matched_element:
                element_id = matched_element['id']

            # Initialize position offset values
            offset_x, offset_y = 0, 0

            # Apply offsets if available
            if element_id and element_id in st.session_state.image_positions:
                position_data = st.session_state.image_positions[element_id]
                offset_x = position_data.get('offset_x', 0)
                offset_y = position_data.get('offset_y', 0)

            # Reduce padding between elements for better space utilization
            zone = {
                'type': obj_type,
                'x': (obj['x'] * width_scale) + offset_x,
                'y': (obj['y'] * height_scale) + offset_y,
                'width': obj['width'] * width_scale,
                'height': obj['height'] * height_scale,
                'priority': self.get_element_priority(obj_type),
                'element': matched_element,
                'needs_text': obj_type in ['intro', 'concept', 'texts', 'title']
            }
            zones.append(zone)

        # Pack any remaining elements
        self.pack_remaining_elements(zones, element_queue, target_width, target_height)

        # Make sure we have title, concept, and text zones
        self.ensure_content_zones(zones, target_width, target_height)

        return {
            'zones': zones,
            'paradigm': 'sample-based',
            'focal_type': self.find_focal_type(zones),
            'margins': {'top': 2, 'right': 2, 'bottom': 2, 'left': 2},  # Minimal margins
            'sample_source': sample.get('filename', 'unknown')
        }

    def ensure_content_zones(self, zones, target_width, target_height):
        """Ensure we have title, concept, and text zones for content placement."""
        # Check for existing zones
        has_title = any(zone['type'] == 'title' for zone in zones)
        has_concept = any(zone['type'] == 'concept' for zone in zones)
        has_text = any(zone['type'] in ['intro', 'texts', 'description'] for zone in zones)

        # Find available areas
        occupied_areas = []
        for zone in zones:
            occupied_areas.append({
                'x': zone['x'],
                'y': zone['y'],
                'width': zone['width'],
                'height': zone['height']
            })

        # Add title zone if missing
        if not has_title:
            # Add a title zone at the top
            title_height = 120
            title_width = target_width - 40

            if self.is_area_free(20, 20, title_width, title_height, occupied_areas):
                zones.append({
                    'type': 'title',
                    'x': 20,
                    'y': 20,
                    'width': title_width,
                    'height': title_height,
                    'priority': 8,
                    'element': None,
                    'needs_text': True
                })

                # Update occupied areas
                occupied_areas.append({
                    'x': 20,
                    'y': 20,
                    'width': title_width,
                    'height': title_height
                })

        # Add concept zone if missing
        if not has_concept:
            # Try to place below title or at top area
            concept_width = min(400, target_width - 40)
            concept_height = 80

            # Find a free area for concept
            for y in range(150, target_height - concept_height, 50):
                for x in range(20, target_width - concept_width, 50):
                    if self.is_area_free(x, y, concept_width, concept_height, occupied_areas):
                        zones.append({
                            'type': 'concept',
                            'x': x,
                            'y': y,
                            'width': concept_width,
                            'height': concept_height,
                            'priority': 7,
                            'element': None,
                            'needs_text': True
                        })

                        # Update occupied areas
                        occupied_areas.append({
                            'x': x,
                            'y': y,
                            'width': concept_width,
                            'height': concept_height
                        })
                        break

                if any(zone['type'] == 'concept' for zone in zones):
                    break

        # Add text zone if missing
        if not has_text:
            # Find the largest available area for text
            text_width = min(500, target_width - 40)
            text_height = min(300, target_height // 3)

            # Grid search for text placement
            best_y = None
            for y in range(target_height // 2, target_height - text_height - 20, 20):
                for x in range(20, target_width - text_width - 20, 20):
                    if self.is_area_free(x, y, text_width, text_height, occupied_areas):
                        best_y = y
                        break

            # Default to bottom area if no suitable space found
            if best_y is None:
                best_y = target_height - text_height - 20

            # Add text zone
            zones.append({
                'type': 'description',
                'x': 20,
                'y': best_y,
                'width': text_width,
                'height': text_height,
                'priority': 3,
                'element': None,
                'needs_text': True
            })

    def is_area_free(self, x, y, width, height, occupied_areas):
        """Check if an area is free of other elements."""
        for area in occupied_areas:
            if not (x + width <= area['x'] or
                   x >= area['x'] + area['width'] or
                   y + height <= area['y'] or
                   y >= area['y'] + area['height']):
                return False
        return True

    def pack_remaining_elements(self, zones, element_queue, target_width, target_height):
        """Pack remaining elements into available spaces."""
        if not element_queue:
            return

        # Find available spaces
        occupied_areas = []
        for zone in zones:
            occupied_areas.append({
                'x': zone['x'],
                'y': zone['y'],
                'width': zone['width'],
                'height': zone['height']
            })

        # Try to find gaps and pack elements
        for item in element_queue:
            elem = item['element']
            elem_type = item['type']

            # Apply position offsets if available
            offset_x, offset_y = 0, 0
            priority_override = None

            # Use element ID to get position data if available
            if elem and 'id' in elem:
                element_id = elem['id']
                if element_id in st.session_state.image_positions:
                    position_data = st.session_state.image_positions[element_id]
                    offset_x = position_data.get('offset_x', 0)
                    offset_y = position_data.get('offset_y', 0)
                    priority_override = position_data.get('priority')

            # Try different positions to fit the element
            min_area = 100 * 100  # Minimum area for an element
            placed = False

            # Simple packing strategy - fill vertical spaces
            for y in range(0, target_height - 100, 50):
                for x in range(0, target_width - 100, 50):
                    test_width = min(200, target_width - x)
                    test_height = min(150, target_height - y)

                    # Check if this area is free
                    if self.is_area_free(x, y, test_width, test_height, occupied_areas):
                        # Apply position offsets
                        adjusted_x = x + offset_x
                        adjusted_y = y + offset_y

                        # Ensure the adjusted position is within bounds
                        adjusted_x = max(0, min(adjusted_x, target_width - test_width))
                        adjusted_y = max(0, min(adjusted_y, target_height - test_height))

                        # Get priority - use override if available
                        priority = priority_override if priority_override is not None else self.get_element_priority(elem_type)

                        zones.append({
                            'type': elem_type,
                            'x': adjusted_x,
                            'y': adjusted_y,
                            'width': test_width,
                            'height': test_height,
                            'priority': priority,
                            'element': elem,
                            'needs_text': False
                        })

                        occupied_areas.append({
                            'x': adjusted_x,
                            'y': adjusted_y,
                            'width': test_width,
                            'height': test_height
                        })
                        placed = True
                        break

                if placed:
                    break

    def get_element_priority(self, element_type):
        """Get priority for different element types."""
        priorities = {
            '3d_shots': 9,
            'title': 8,
            'concept': 7,
            'site_plan': 6,
            'plans': 6,
            'elevations': 5,
            'sections': 5,
            'sketch': 4,
            'logo': 3,
            'intro': 2,
            'texts': 2,
            'collage': 1
        }
        return priorities.get(element_type, 1)

    def find_focal_type(self, zones):
        """Find the focal element type based on priority."""
        focal_type = None
        max_priority = -1

        for zone in zones:
            if zone['priority'] > max_priority:
                max_priority = zone['priority']
                focal_type = zone['type']

        return focal_type

    def create_simple_fallback_layout(self, elements, dimensions):
        """Create a better layout optimized for architectural visualization."""
        width, height = dimensions
        zones = []

        # Add title zone at top
        title_height = 100
        zones.append({
            'type': 'title',
            'x': 20,
            'y': 20,
            'width': width - 40,
            'height': title_height,
            'priority': 8,
            'element': None,
            'needs_text': True
        })

        # Add concept zone
        concept_height = 70
        zones.append({
            'type': 'concept',
            'x': 20,
            'y': 20 + title_height + 20,
            'width': width - 40,
            'height': concept_height,
            'priority': 7,
            'element': None,
            'needs_text': True
        })

        # Start content area below concept
        current_y = 20 + title_height + 20 + concept_height + 30

        # Categorize elements by type
        element_by_type = {
            'main_visuals': [],  # 3d shots
            'plans': [],  # plans, site_plan
            'sections': [],  # sections, elevations
            'support': []  # everything else
        }

        for elem in elements:
            elem_type = elem.get('type', elem.get('class', 'unknown')).lower()

            if '3d' in elem_type or 'shots' in elem_type or 'sketch' in elem_type:
                element_by_type['main_visuals'].append(elem)
            elif 'plan' in elem_type:
                element_by_type['plans'].append(elem)
            elif 'section' in elem_type or 'elevation' in elem_type:
                element_by_type['sections'].append(elem)
            else:
                element_by_type['support'].append(elem)

        # Calculate available space
        content_height = height - current_y - 200  # Reserve space at bottom for description

        # LAYOUT STRATEGY:
        # 1. Main visuals (3D) get the largest real estate and likely go on top
        # 2. Plans usually go next
        # 3. Sections and elevations
        # 4. Support elements

        # Initialize zones to be filled
        if element_by_type['main_visuals']:
            # For main visuals, create a larger showcase area
            showcase_height = min(450, content_height * 0.6)  # Increased from 350 to 450
            showcase_width = width - 40

            # If we have plans, still use a larger allocation
            if element_by_type['plans']:
                showcase_width = (width - 60) * 0.7

            main_vis_zone = {
                'type': 'main_visual_zone',
                'x': 20,
                'y': current_y,
                'width': showcase_width,
                'height': showcase_height
            }

            # Add main visual elements using available space
            main_vis_elements = element_by_type['main_visuals']
            for i, elem in enumerate(main_vis_elements):
                if i >= 2:  # Limit to 2 main visuals to avoid overcrowding
                    break

                # Get position offsets if available
                offset_x, offset_y = 0, 0
                if 'id' in elem:
                    element_id = elem['id']
                    if element_id in st.session_state.image_positions:
                        position_data = st.session_state.image_positions[element_id]
                        offset_x = position_data.get('offset_x', 0)
                        offset_y = position_data.get('offset_y', 0)

                # For multiple elements, divide the zone
                elem_width = showcase_width
                elem_height = showcase_height / min(2, len(main_vis_elements))
                elem_x = main_vis_zone['x'] + offset_x
                elem_y = main_vis_zone['y'] + (i * elem_height) + offset_y

                # Create zone for this element
                zones.append({
                    'type': elem.get('type', 'unknown'),
                    'x': elem_x,
                    'y': elem_y,
                    'width': elem_width,
                    'height': elem_height,
                    'priority': 9 - i,  # Higher priority for first elements
                    'element': elem
                })

            # Update current Y position
            current_y += showcase_height + 20

        # Handle plans
        if element_by_type['plans']:
            plan_height = min(300, (content_height - (current_y - (title_height + concept_height + 70))) * 0.4)

            # Position plans section
            if element_by_type['main_visuals']:
                # If we have main visuals, place plans to the right of them
                plan_x = 20 + showcase_width + 20
                plan_y = current_y - showcase_height
                plan_width = width - plan_x - 20
                plan_height = showcase_height
            else:
                # Otherwise, place plans in their own row
                plan_x = 20
                plan_y = current_y
                plan_width = width - 40
                current_y += plan_height + 20  # Update current Y

            # Add each plan
            for i, elem in enumerate(element_by_type['plans']):
                if i >= 2:  # Limit to 2 plans for clarity
                    break

                # Get position offsets if available
                offset_x, offset_y = 0, 0
                if 'id' in elem:
                    element_id = elem['id']
                    if element_id in st.session_state.image_positions:
                        position_data = st.session_state.image_positions[element_id]
                        offset_x = position_data.get('offset_x', 0)
                        offset_y = position_data.get('offset_y', 0)

                # For multiple elements, divide the zone
                elem_width = plan_width
                elem_height = plan_height / min(2, len(element_by_type['plans']))
                elem_x = plan_x + offset_x
                elem_y = plan_y + (i * elem_height) + offset_y

                zones.append({
                    'type': elem.get('type', 'unknown'),
                    'x': elem_x,
                    'y': elem_y,
                    'width': elem_width,
                    'height': elem_height,
                    'priority': 6 - i,
                    'element': elem
                })

        # Handle sections and elevations
        sections_and_elevations = element_by_type['sections']
        if sections_and_elevations:
            section_height = min(250, (content_height - (current_y - (title_height + concept_height + 70))) * 0.4)
            section_y = current_y

            # Add each section/elevation
            section_width = (width - 40) / min(2, len(sections_and_elevations))

            for i, elem in enumerate(sections_and_elevations):
                if i >= 2:  # Limit to 2 sections/elevations
                    break

                # Get position offsets if available
                offset_x, offset_y = 0, 0
                if 'id' in elem:
                    element_id = elem['id']
                    if element_id in st.session_state.image_positions:
                        position_data = st.session_state.image_positions[element_id]
                        offset_x = position_data.get('offset_x', 0)
                        offset_y = position_data.get('offset_y', 0)

                # Calculate position
                elem_x = 20 + (i * section_width) + offset_x
                elem_y = section_y + offset_y

                # Create zone for this element
                zones.append({
                    'type': elem.get('type', 'unknown'),
                    'x': elem_x,
                    'y': elem_y,
                    'width': section_width - 10,  # Gap between sections
                    'height': section_height,
                    'priority': 5 - i,
                    'element': elem
                })

            # Update current Y position
            current_y += section_height + 20

        # Handle any remaining elements
        remaining_elements = element_by_type['support']
        if remaining_elements:
            # Use a simple grid for remaining elements
            remaining_y = current_y
            remaining_height = min(200, height - remaining_y - 160)  # Leave room for description

            # Determine number of elements per row (1-3)
            elems_per_row = min(3, len(remaining_elements))
            elem_width = (width - 40 - ((elems_per_row - 1) * 10)) / elems_per_row

            for i, elem in enumerate(remaining_elements):
                # Calculate row and column
                row = i // elems_per_row
                col = i % elems_per_row

                # Get position offsets if available
                offset_x, offset_y = 0, 0
                if 'id' in elem:
                    element_id = elem['id']
                    if element_id in st.session_state.image_positions:
                        position_data = st.session_state.image_positions[element_id]
                        offset_x = position_data.get('offset_x', 0)
                        offset_y = position_data.get('offset_y', 0)

                # Calculate position
                elem_x = 20 + (col * (elem_width + 10)) + offset_x
                elem_y = remaining_y + (row * (remaining_height / 2 + 10)) + offset_y

                # Create zone for this element
                zones.append({
                    'type': elem.get('type', 'unknown'),
                    'x': elem_x,
                    'y': elem_y,
                    'width': elem_width,
                    'height': remaining_height / 2,
                    'priority': 2,
                    'element': elem
                })

        # Add description zone at bottom
        desc_y = height - 140
        zones.append({
            'type': 'description',
            'x': 20,
            'y': desc_y,
            'width': width - 40,
            'height': 120,
            'priority': 3,
            'element': None,
            'needs_text': True
        })

        return {
            'zones': zones,
            'paradigm': 'architectural-optimized',
            'focal_type': 'main_visual' if element_by_type['main_visuals'] else 'plan',
            'margins': {'top': 20, 'right': 20, 'bottom': 20, 'left': 20}
        }

    def assemble_professional_poster(self, layout, elements, content, color_palette, dimensions, background_color, selected_font='Josefin Sans'):
        """Assemble the poster with professional standards and dynamic background."""
        try:
            width, height = dimensions

            # Use white as the background color regardless of the extracted color
            background_color = '#FFFFFF'

            # Create poster with selected background color
            poster = Image.new('RGB', (width, height), color=background_color)
            draw = ImageDraw.Draw(poster)

            # Apply margins
            margins = layout.get('margins', {'top': 2, 'right': 2, 'bottom': 2, 'left': 2})  # Minimal margins

            # Log rendering info
            self.log_status(f"Rendering poster with {len(layout.get('zones', []))} zones")

            # Make sure we have a title zone
            has_title_zone = any(zone.get('type') == 'title' for zone in layout.get('zones', []))
            if not has_title_zone and layout.get('zones'):
                # Add a title zone at the top if none exists
                title_height = 120
                layout['zones'].append({
                    'type': 'title',
                    'x': 20,
                    'y': 20,
                    'width': width - 40,
                    'height': title_height,
                    'priority': 8,
                    'element': None,
                    'needs_text': True
                })
                self.log_status("Added missing title zone")

            # Place elements in their zones
            for zone in layout.get('zones', []):
                try:
                    # Skip title, concept, and description if content placement is in progress
                    if 'content_placement' in st.session_state and st.session_state.content_placement:
                        if zone.get('type') in ['title', 'concept', 'description', 'texts', 'intro']:
                            continue

                    self.render_zone(poster, zone, content, color_palette, margins, background_color, selected_font)
                except Exception as e:
                    self.log_status(f"Error rendering zone {zone.get('type', 'unknown')}: {str(e)}")

            return poster

        except Exception as e:
            self.log_status(f"Error assembling poster: {str(e)}")
            import traceback
            self.log_status(traceback.format_exc())
            # Return white poster as fallback
            return Image.new('RGB', dimensions, '#FFFFFF')

    def render_zone(self, poster, zone, content, color_palette, margins, background_color, selected_font='Josefin Sans'):
        """Render a specific zone with proper styling and dynamic background consideration."""
        try:
            x = max(0, int(zone['x']))
            y = max(0, int(zone['y']))
            width = max(1, int(zone['width']))
            height = max(1, int(zone['height']))
            zone_type = zone['type']

            # Use minimal padding for better space utilization
            padding = 5
            inner_x = x + padding
            inner_y = y + padding
            inner_width = max(1, width - 2*padding)
            inner_height = max(1, height - 2*padding)

            # Log rendering for each zone type
            self.log_status(f"Rendering zone: {zone_type} at ({x}, {y}) with size {width}x{height}")

            if zone_type == 'title':
                # Get the actual title from content
                title_text = content.get('title', '').strip()
                if not title_text and 'edited_content' in st.session_state and st.session_state.edited_content:
                    title_text = st.session_state.edited_content.get('title', '').strip()

                # Use the header color from palette for title
                text_color = color_palette[2] if color_palette and len(color_palette) > 2 else '#000000'

                # Apply the title size factor for larger titles
                title_size_factor = st.session_state.get('title_size_factor', 1.5)
                self.render_title(poster, inner_x, inner_y, inner_width, inner_height,
                                {'title': title_text},
                                color_palette, background_color, selected_font, title_size_factor)

            elif zone_type == 'concept':
                # Get concept text
                concept_text = content.get('concept', '').strip()
                if not concept_text and 'edited_content' in st.session_state and st.session_state.edited_content:
                    concept_text = st.session_state.edited_content.get('concept', '').strip()
                self.render_text_element(poster, inner_x, inner_y, inner_width, inner_height,
                                        concept_text, color_palette, 'concept', background_color, selected_font)

            elif zone_type in ['3d_shots', 'plans', 'elevations', 'sections', 'site_plan', 'sketch', 'collage']:
                if zone.get('element') and zone['element'].get('image'):
                    self.render_image_element(poster, inner_x, inner_y, inner_width, inner_height,
                                            zone['element']['image'], color_palette)

            elif zone_type in ['intro', 'description']:
                # Get description text
                desc_text = content.get('description', '').strip()
                if not desc_text and 'edited_content' in st.session_state and st.session_state.edited_content:
                    desc_text = st.session_state.edited_content.get('description', '').strip()
                self.render_text_element(poster, inner_x, inner_y, inner_width, inner_height,
                                        desc_text, color_palette, 'description', background_color, selected_font)

            elif zone_type == 'texts':
                # Get text content
                text_content = content.get('info', '').strip()
                if not text_content and 'edited_content' in st.session_state and st.session_state.edited_content:
                    text_content = st.session_state.edited_content.get('info', '').strip()
                if not text_content:
                    text_content = 'Sustainable design principles with community-focused spaces and net-zero energy goals.'
                self.render_text_element(poster, inner_x, inner_y, inner_width, inner_height,
                                        text_content, color_palette, 'texts', background_color, selected_font)

            elif zone_type == 'logo':
                # Check if we have a logo element
                logo_element = None
                for elem in st.session_state.get('element_data', []):
                    if elem.get('type') == 'logo' and elem.get('image'):
                        logo_element = elem['image']
                        break

                if logo_element:
                    # Render logo image
                    self.render_image_element(poster, inner_x, inner_y, inner_width, inner_height,
                                            logo_element, color_palette)
                else:
                    # Fallback to text logo with accent color
                    accent_color = color_palette[3] if color_palette and len(color_palette) > 3 else '#000000'
                    self.render_logo(poster, inner_x, inner_y, inner_width, inner_height,
                                    content, color_palette, background_color, selected_font)

        except Exception as e:
            self.log_status(f"Error in render_zone: {str(e)}")

    def render_title(self, poster, x, y, width, height, content, color_palette, background_color, selected_font='Arial', size_factor=3.0, custom_color=None):
        """Render title with dynamic sizing to fill available space."""
        try:
            draw = ImageDraw.Draw(poster)

            # Get title text
            title_text = content.get('title', 'ARCHITECTURAL PROJECT')

            # Determine text color - use custom color if provided
            if custom_color:
                text_color = custom_color
            elif color_palette and len(color_palette) > 2:
                text_color = color_palette[2]  # Headers color (usually 3rd color)
            else:
                # Fallback to contrast-based color
                text_color = self.get_text_color_for_background(background_color)
                
            # Calculate font size based on title area
            # Base size factor on available height or width, whichever is more constraining
            base_font_size = min(height // 2, width // (len(title_text) // 2))
            
            # Apply size factor (now up to 5.0x)
            font_size = int(base_font_size * size_factor)
            font_size = max(12, min(font_size, 120))  # Limit to reasonable bounds
            
            # Adjust style based on session state
            font_style = st.session_state.get('selected_font_style', 'Regular')
            use_bold = st.session_state.get('text_bold', False)
            
            # Load font with appropriate size and style
            font = self.load_font(font_size, selected_font, font_style, use_bold)
            
            # Create shadow or outline effects if enabled
            use_shadow = st.session_state.get('text_shadow', False)
            use_outline = st.session_state.get('text_outline', False)

            # Draw title centered
            try:
                # Get text size for centering
                try:
                    text_bbox = font.getbbox(title_text)
                    text_width = text_bbox[2] - text_bbox[0]
                    text_height = text_bbox[3] - text_bbox[1]
                except:
                    # Estimate text size based on font size if getbbox fails
                    text_width = len(title_text) * font_size // 2
                    text_height = font_size

                # Center the text horizontally and vertically
                centered_x = x + (width - text_width) // 2
                centered_y = y + (height - text_height) // 2
                
                # Draw shadow if enabled
                if use_shadow:
                    shadow_offset = max(1, font_size // 20)
                    draw.text((centered_x + shadow_offset, centered_y + shadow_offset), 
                             title_text, fill="#333333", font=font)
                
                # Draw outline if enabled
                if use_outline:
                    outline_size = max(1, font_size // 25)
                    for offset_x in range(-outline_size, outline_size + 1):
                        for offset_y in range(-outline_size, outline_size + 1):
                            if offset_x != 0 or offset_y != 0:  # Skip the center (will be drawn normally)
                                draw.text((centered_x + offset_x, centered_y + offset_y), 
                                         title_text, fill="#000000", font=font)

                # Draw the main text
                draw.text((centered_x, centered_y), title_text, fill=text_color, font=font)

            except Exception as e:
                self.log_status(f"Error centering title text: {str(e)}")
                # Fallback to left-aligned if centering fails
                draw.text((x + 10, y + 10), title_text, fill=text_color, font=font)

        except Exception as e:
            self.log_status(f"Error rendering title: {str(e)}")
            # Last resort fallback
            try:
                default_font = ImageFont.load_default()
                draw = ImageDraw.Draw(poster)
                draw.text((x + 10, y + 10), title_text, fill="#000000", font=default_font)
            except:
                pass

    def render_text_element(self, poster, x, y, width, height, text, color_palette, element_type, background_color, selected_font='Arial', text_color=None, size_factor=1.0):
        """Render text elements with proper contrast and better space filling."""
        try:
            draw = ImageDraw.Draw(poster)

            # Preserve line breaks from the input text
            text = text.replace('\\n', '\n')

            # Get size factor from the element type, with higher values now supported
            if element_type == 'concept':
                size_factor = st.session_state.get('concept_size_factor', 2.0)
            elif element_type == 'description':
                size_factor = st.session_state.get('desc_size_factor', 1.5)
            elif element_type == 'additional_text':
                size_factor = st.session_state.get('add_size_factor', 1.0)

            # Calculate base font size based on available space
            base_font_size = height // 15  # Approximately divide height into 15 lines
            font_size = int(base_font_size * size_factor)
            font_size = max(10, min(font_size, 60))  # Reasonable bounds
            
            # Get font style and effects
            font_style = st.session_state.get('selected_font_style', 'Regular')
            use_bold = st.session_state.get('text_bold', False)
            use_shadow = st.session_state.get('text_shadow', False)
            use_outline = st.session_state.get('text_outline', False)
            
            # Load appropriate font
            font = self.load_font(font_size, selected_font, font_style, use_bold)

            # Get text color with better contrast based on dynamic background or use provided color
            if text_color:
                # Use the provided color
                fill_color = text_color
            else:
                # Use default color based on element type
                if element_type == 'concept':
                    fill_color = color_palette[1] if color_palette and len(color_palette) > 1 else self.get_text_color_for_background(background_color)
                elif element_type in ['description', 'intro', 'texts', 'additional_text']:
                    fill_color = color_palette[3] if color_palette and len(color_palette) > 3 else self.get_text_color_for_background(background_color)
                else:
                    fill_color = self.get_text_color_for_background(background_color)

            # Render text with better filling
            # Split by actual newlines first to preserve user formatting
            paragraphs = text.split('\n')

            all_lines = []
            for paragraph in paragraphs:
                # Wrap each paragraph to maintain paragraph structure
                wrapped = self.wrap_text(paragraph, width - 20, font)
                all_lines.extend(wrapped)
                # Add extra line between paragraphs
                if paragraphs.index(paragraph) < len(paragraphs) - 1:
                    all_lines.append("")

            # Calculate line height based on font size
            line_height = font_size + 4  # Add a little extra space

            # Start from top with small margins
            current_y = y + 10

            # Draw all lines of text, ensuring we don't exceed the height
            for line in all_lines:
                if current_y + line_height < y + height - 10:
                    # Add left padding
                    left_padding = 10
                    
                    # Apply shadow effect if enabled
                    if use_shadow:
                        shadow_offset = max(1, font_size // 20)
                        draw.text((x + left_padding + shadow_offset, current_y + shadow_offset), 
                                 line, fill="#333333", font=font)
                    
                    # Apply outline effect if enabled
                    if use_outline:
                        outline_size = max(1, font_size // 25)
                        for offset_x in range(-outline_size, outline_size + 1):
                            for offset_y in range(-outline_size, outline_size + 1):
                                if offset_x != 0 or offset_y != 0:  # Skip the center
                                    draw.text((x + left_padding + offset_x, current_y + offset_y), 
                                             line, fill="#000000", font=font)
                    
                    # Draw the main text
                    draw.text((x + left_padding, current_y), line, fill=fill_color, font=font)
                    current_y += line_height
                else:
                    # If we're about to exceed the height, stop drawing
                    break

        except Exception as e:
            self.log_status(f"Error rendering text element {element_type}: {str(e)}")
            # Try a simple fallback approach
            try:
                draw = ImageDraw.Draw(poster)
                # Use default font
                default_font = ImageFont.load_default()
                # Get suitable text color
                text_color = self.get_text_color_for_background(background_color)
                # Simple word wrapping
                words = text.split()
                lines = []
                current_line = ""
                for word in words:
                    test_line = current_line + word + " "
                    # Simple width check
                    if len(test_line) * 8 < width - 20:
                        current_line = test_line
                    else:
                        lines.append(current_line)
                        current_line = word + " "

                if current_line:
                    lines.append(current_line)

                # Draw text
                current_y = y + 5
                for line in lines:
                    if current_y + 20 < y + height - 5:
                        draw.text((x + 8, current_y), line, fill=text_color, font=default_font)
                        current_y += 20
            except:
                # Last resort fallback
                draw = ImageDraw.Draw(poster)
                draw.text((x + 8, y + 8), "Text rendering failed", fill="#FF0000")

    def render_image_element(self, poster, x, y, width, height, image, color_palette):
        """Render image elements to maximize their display size and minimize background space."""
        try:
            # Almost eliminate padding to maximize image display
            padding = 1  # Minimal padding
            effective_width = width - 2 * padding
            effective_height = height - 2 * padding

            # Expand small zones for better visibility
            min_display_size = 250
            if effective_width < min_display_size or effective_height < min_display_size:
                # If zone is too small, try to expand it if there's room
                self.log_status(f"Image zone too small ({effective_width}x{effective_height}), expanding")

                if effective_width < min_display_size and x + min_display_size + padding*2 <= poster.width:
                    effective_width = min_display_size
                    width = effective_width + padding*2

                if effective_height < min_display_size and y + min_display_size + padding*2 <= poster.height:
                    effective_height = min_display_size
                    height = effective_height + padding*2

            # We'll use a different approach to fit the image:
            # 1. For architectural drawings that typically have white backgrounds, we'll use fill mode
            # 2. For photos/renders, we'll use cover mode (like CSS background-size: cover)

            # First, determine if this is likely a drawing (light background) or a photo/render
            is_drawing = self.is_light_background_image(image)

            if is_drawing:
                # For drawings, we'll try to fill the space without cropping (maintain aspect ratio)
                resized_image = self.fit_image_proportionally(image, effective_width, effective_height)
            else:
                # For photos/renders, use "cover" mode (fill entire space, cropping if necessary)
                resized_image = self.fit_image_cover_mode(image, effective_width, effective_height)

            if resized_image is None:
                return

            # Center the image within the zone
            paste_x = x + padding + (effective_width - resized_image.width) // 2
            paste_y = y + padding + (effective_height - resized_image.height) // 2

            # Paste the image
            poster.paste(resized_image, (int(paste_x), int(paste_y)))

        except Exception as e:
            self.log_status(f"Error rendering image: {str(e)}")

    def fit_image_proportionally(self, image, target_width, target_height):
        """Fit image to target dimensions preserving aspect ratio, scaling to fill as much as possible."""
        try:
            if not image or not hasattr(image, 'width') or not hasattr(image, 'height'):
                return None

            # Calculate aspect ratios
            image_ratio = image.width / image.height
            target_ratio = target_width / target_height

            # Scale image to fill as much of the target area as possible without distortion
            # Use a slightly larger scale factor to maximize image presence
            scale_factor = 1.1  # Increase to 110% fill

            if image_ratio > target_ratio:
                # Image is wider - scale based on width
                new_width = int(target_width * scale_factor)
                new_height = int(new_width / image_ratio)

                # Make sure we're not exceeding target height too much
                if new_height > target_height * 1.3:  # Allow 30% overflow
                    new_height = int(target_height * 1.3)
                    new_width = int(new_height * image_ratio)
            else:
                # Image is taller - scale based on height
                new_height = int(target_height * scale_factor)
                new_width = int(new_height * image_ratio)

                # Make sure we're not exceeding target width too much
                if new_width > target_width * 1.3:  # Allow 30% overflow
                    new_width = int(target_width * 1.3)
                    new_height = int(new_width / image_ratio)

            # Ensure minimum dimensions
            new_width = max(10, new_width)
            new_height = max(10, new_height)

            # Resize with high quality
            resized = image.resize((new_width, new_height), Image.LANCZOS)
            return resized

        except Exception as e:
            self.log_status(f"Error fitting image proportionally: {str(e)}")
            return None

    def fit_image_cover_mode(self, image, target_width, target_height):
        """Fit image using 'cover' mode - fills entire target area, cropping if necessary."""
        try:
            if not image or not hasattr(image, 'width') or not hasattr(image, 'height'):
                return None

            # Calculate aspect ratios
            image_ratio = image.width / image.height
            target_ratio = target_width / target_height

            # Determine dimensions to resize image (before potential cropping)
            if image_ratio > target_ratio:
                # Image is wider - match height and crop sides
                resize_height = target_height
                resize_width = int(resize_height * image_ratio)
            else:
                # Image is taller - match width and crop top/bottom
                resize_width = target_width
                resize_height = int(resize_width / image_ratio)

            # Resize to these intermediate dimensions
            resized = image.resize((resize_width, resize_height), Image.LANCZOS)

            # If resizing is sufficient and no cropping needed, return the resized image
            if resize_width == target_width and resize_height == target_height:
                return resized

            # Center-crop to target dimensions
            left = (resize_width - target_width) // 2
            top = (resize_height - target_height) // 2
            right = left + target_width
            bottom = top + target_height

            # Ensure crop dimensions don't exceed the image
            left = max(0, left)
            top = max(0, top)
            right = min(resize_width, right)
            bottom = min(resize_height, bottom)

            # Crop to fit target dimensions exactly
            cropped = resized.crop((left, top, right, bottom))
            return cropped

        except Exception as e:
            self.log_status(f"Error fitting image in cover mode: {str(e)}")
            return None

    def is_light_background_image(self, image):
        """Detect if image has a light/white background (common for architectural drawings)."""
        try:
            # Convert to RGB if needed
            if image.mode != 'RGB':
                image = image.convert('RGB')

            # Sample the edges of the image
            width, height = image.size
            edge_pixels = []

            # Sample pixels from the edges
            for x in range(0, width, max(1, width // 20)):
                edge_pixels.append(image.getpixel((x, 0)))
                edge_pixels.append(image.getpixel((x, height-1)))

            for y in range(0, height, max(1, height // 20)):
                edge_pixels.append(image.getpixel((0, y)))
                edge_pixels.append(image.getpixel((width-1, y)))

            # Calculate average brightness
            brightness_sum = 0
            for pixel in edge_pixels:
                r, g, b = pixel
                brightness = (r + g + b) / 3
                brightness_sum += brightness

            avg_brightness = brightness_sum / len(edge_pixels)

            # If average brightness is high, it's likely a light background
            return avg_brightness > 200

        except Exception as e:
            self.log_status(f"Error detecting image background: {str(e)}")
            return False

    def render_logo(self, poster, x, y, width, height, content, color_palette, background_color, selected_font='Josefin Sans'):
        """Render logo with proper contrast against dynamic background."""
        try:
            draw = ImageDraw.Draw(poster)

            # Get project name from content for logo
            project_name = content.get('title', '').strip()
            if not project_name and st.session_state.edited_content:
                project_name = st.session_state.edited_content.get('title', '').strip()

            # Add text with proper styling based on background
            font = ImageFont.load_default()
            text_color = self.get_text_color_for_background(background_color)

            if project_name:
                draw.text((x + 10, y + 10), project_name, fill=text_color, font=font)

        except Exception as e:
            self.log_status(f"Error rendering logo: {str(e)}")

    def wrap_text(self, text, max_width, font):
        """Wrap text to fit within specified width."""
        lines = []
        words = text.split()
        current_line = ""

        for word in words:
            test_line = current_line + word + " "

            try:
                # Estimate the width of the line
                text_width = len(test_line) * 6  # Simple estimation for default font

                if text_width <= max_width:
                    current_line = test_line
                else:
                    if current_line:
                        lines.append(current_line.strip())
                    current_line = word + " "
            except:
                # Fallback estimation
                if len(test_line) * 6 <= max_width:
                    current_line = test_line
                else:
                    if current_line:
                        lines.append(current_line.strip())
                    current_line = word + " "

        if current_line:
            lines.append(current_line.strip())

        return lines

    def place_content_on_poster(self, poster, content, placement, color_palette, background_color, selected_font='Josefin Sans'):
        """Place content on the poster according to user-defined placement."""
        try:
            # Create a copy of the poster to avoid modifying the original
            result_poster = poster.copy()
            draw = ImageDraw.Draw(result_poster)

            # Add title
            if 'title' in placement:
                title_zone = placement['title']
                x = max(0, int(title_zone['x']))
                y = max(0, int(title_zone['y']))
                width = max(1, int(title_zone['width']))
                height = max(1, int(title_zone['height']))

                # Get title size factor
                title_size_factor = st.session_state.get('title_size_factor', 1.5)

                # Render title with custom size factor and color
                self.render_title(
                    result_poster,
                    x, y, width, height,
                    {'title': content.get('title')},
                    color_palette,
                    background_color,
                    selected_font,
                    title_size_factor,
                    custom_color=content.get('title_color')
                )

            # Add concept
            if 'concept' in placement and content.get('concept'):
                concept_zone = placement['concept']
                x = max(0, int(concept_zone['x']))
                y = max(0, int(concept_zone['y']))
                width = max(1, int(concept_zone['width']))
                height = max(1, int(concept_zone['height']))

                # Render concept
                self.render_text_element(
                    result_poster,
                    x, y, width, height,
                    content.get('concept', 'A contemporary design solution.'),
                    color_palette,
                    'concept',
                    background_color,
                    selected_font,
                    text_color=content.get('concept_color')
                )

            # Add description/text
            if 'description' in placement and content.get('description'):
                text_zone = placement['description']
                x = max(0, int(text_zone['x']))
                y = max(0, int(text_zone['y']))
                width = max(1, int(text_zone['width']))
                height = max(1, int(text_zone['height']))

                # Render description
                self.render_text_element(
                    result_poster,
                    x, y, width, height,
                    content.get('description', 'This architectural project represents a thoughtful approach to modern design.'),
                    color_palette,
                    'description',
                    background_color,
                    selected_font,
                    text_color=content.get('description_color')
                )

            # Add additional text if present
            if 'additional_text' in placement and content.get('additional_text'):
                add_zone = placement['additional_text']
                x = max(0, int(add_zone['x']))
                y = max(0, int(add_zone['y']))
                width = max(1, int(add_zone['width']))
                height = max(1, int(add_zone['height']))

                # Render additional text
                self.render_text_element(
                    result_poster,
                    x, y, width, height,
                    content.get('additional_text', ''),
                    color_palette,
                    'additional_text',
                    background_color,
                    selected_font,
                    text_color=content.get('additional_color')
                )

            return result_poster

        except Exception as e:
            self.log_status(f"Error placing content: {str(e)}")
            import traceback
            self.log_status(traceback.format_exc())
            return poster  # Return the original if placing content fails

    def get_text_color_for_background(self, bg_color):
        """Get appropriate text color based on background."""
        if bg_color.startswith('#'):
            try:
                r = int(bg_color[1:3], 16)
                g = int(bg_color[3:5], 16)
                b = int(bg_color[5:7], 16)

                # Calculate luminance
                luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255

                # Return white for dark backgrounds, black for light
                return '#FFFFFF' if luminance < 0.5 else '#000000'
            except:
                return '#000000'
        else:
            return '#000000'

# Application entry point
if __name__ == "__main__":
    app = ProfessionalPosterGenerator()
    app.run()